import {task} from 'hardhat/config'
import fs from 'fs'
import {Deployment} from 'hardhat-deploy/types'
import {getImplementation, getProxyAdmin} from '../deploy/helpers/eip1967'
import {contractAs} from '../deploy/helpers/typed'
import {
  ERC20_ABI,
  Erc20Reader,
  GATEWAY_ABI,
  GatewayReader,
  PEGGED_TOKEN_ABI,
  PeggedTokenReader,
  TREASURY_ABI,
  TreasuryReader,
} from '../deploy/helpers/abis'
import {INSTANCES} from './helpers/instances'
import {ReleaseContract, ReleaseManifest} from './helpers/release'

/**
 * Generate a release manifest from the deploy artifacts and on-chain state.
 *
 * Output: releases/<instance>/<network>-<version>.json, the schema consumed by the e2e suite
 * (test/e2e/deployed-contracts.test.ts) and scripts/run-e2e-tests.sh, typed in ./helpers/release.ts:
 *
 *   { version, notes?, network, chainId, instance,
 *     contracts: {
 *       PeggedToken:      {address, name, symbol},
 *       Treasury:         {address},
 *       Gateway:          {address, implementation, proxyAdmin},
 *       StakingVault:     {address, implementation, proxyAdmin},
 *       YieldDistributor: {address, implementation, proxyAdmin},
 *       YieldManager:     {address},   // optional: post-launch periphery, included when deployed
 *     },
 *     oracles: { <deployment alias>: {address} },   // optional: price feeds deployed from this repo
 *     whitelistedTokens: { <token>: {symbol, token, vault, oracle, stalePeriod} },
 *     governance: { owner } }
 *
 * `contracts` keeps Vesper2's core roles only. Price feed adapters this repo deployed for the instance's collateral
 * are listed under `oracles` by deployment name (any artifact whose address is a collateral's `oracle`); external
 * oracles appear only as a collateral's `oracle`.
 *
 * A release is cut once the upgrade is live (after the Safe executes), so proxy fields, token name/symbol and the
 * owner are read on-chain. The task refuses while an upgrade or Treasury migration queued for the Safe is still
 * pending, and the deploy-time owner in the constructor args goes stale after the governance handover.
 *
 * Each run also overwrites releases/<instance>/<network>-latest.json with the same content, so the release PR shows
 * the delta as a diff of that file and `git log -p` on it is the release history. It is never moved back to an older
 * version.
 *
 * Versioning convention: manifests are IMMUTABLE once cut; the task refuses to overwrite an existing version.
 * Bump on every change to the deployed composition:
 *   major = core redeploy / treasury migration; minor = additive (new contract, new collateral);
 *   patch = in-place implementation upgrade or config-only change.
 * The release-to-release delta is mechanical:
 *   git diff releases/<inst>/<net>-latest.json        # before committing a new release
 *   git diff --no-index releases/<inst>/<net>-<old>.json releases/<inst>/<net>-<new>.json
 *
 * Usage:
 *   npx hardhat create-release --release 1.1.1 --network ethereum            # all deployed instances
 *   npx hardhat create-release --release 1.1.1 --instance vesper-usd --network ethereum
 *   npx hardhat create-release --release 1.1.1 --notes "upgrade YieldDistributor" --network ethereum
 */

// Deploy artifacts and manifests are files this repo writes, read back as what it wrote
const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file).toString()) as T

// Compares `x.y.z[-pre]` versions; a pre-release sorts before its release
const compareVersions = (a: string, b: string): number => {
  const parse = (v: string) => {
    const [core, pre] = v.split('-', 2)
    return {core: core.split('.').map(Number), pre}
  }
  const x = parse(a)
  const y = parse(b)
  for (let i = 0; i < 3; i++) {
    const d = (x.core[i] ?? 0) - (y.core[i] ?? 0)
    if (d) return d
  }
  if (x.pre === y.pre) return 0
  if (!x.pre) return 1
  if (!y.pre) return -1
  return x.pre < y.pre ? -1 : 1
}

interface ReleaseArgs {
  release: string
  instance?: string
  notes?: string
}

task(
  'create-release',
  'Generate a release manifest (releases/<instance>/<network>-<version>.json) from deploy artifacts',
)
  .addParam('release', 'Release semantic version, e.g. 1.1.1')
  .addOptionalParam('instance', 'Limit to one instance dir (e.g. vesper-usd). Default: every deployed instance.')
  .addOptionalParam('notes', 'One-line change note stored in the manifest (what this release adds/changes)')
  .setAction(async ({release, instance, notes}: ReleaseArgs, hre) => {
    const {ethers} = hre
    const network = hre.network.name
    const dir = `./deployments/${network}`
    if (!fs.existsSync(dir)) {
      throw new Error(`No deployments found for network '${network}' (${dir}).`)
    }

    const exists = (alias: string) => fs.existsSync(`${dir}/${alias}.json`)
    const get = (alias: string) => readJson<Deployment>(`${dir}/${alias}.json`)

    if (instance && !INSTANCES[instance]) {
      throw new Error(`Unknown instance '${instance}'. Known: ${Object.keys(INSTANCES).join(', ')}`)
    }
    const targets = instance ? [instance] : Object.keys(INSTANCES)

    // address -> deployment alias, to recognise collateral oracles deployed from this repo. Proxy companions share
    // or shadow their alias's address, so skip them.
    const deployedAliases: Record<string, string> = {}
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      if (/_(Proxy|ProxyAdmin|Implementation)\.json$/.test(file)) continue
      deployedAliases[get(file.replace('.json', '')).address.toLowerCase()] = file.replace('.json', '')
    }
    const pending: {file: string; latest: string; data: ReleaseManifest}[] = []

    for (const instDir of targets) {
      const roles = INSTANCES[instDir]

      // Deployed? The pegged-token deployment is the instance-unique marker.
      if (!exists(roles.PeggedToken)) {
        if (instance) {
          throw new Error(`Instance '${instDir}' is not deployed on '${network}' (${roles.PeggedToken}.json missing).`)
        }
        continue // auto mode: silently skip instances that aren't deployed
      }

      // address only, plus implementation/proxyAdmin iff a ProxyAdmin deploy exists (= upgradeable)
      const contract = async (alias: string): Promise<ReleaseContract> => {
        const {address} = get(alias)
        if (!exists(`${alias}_ProxyAdmin`)) return {address}
        const implementation = await getImplementation(ethers.provider, address)
        // The artifact records a queued upgrade before the Safe executes it, so a mismatch means it isn't live yet
        const recorded = get(`${alias}_Proxy`).implementation
        if (recorded && recorded.toLowerCase() !== implementation.toLowerCase()) {
          throw new Error(
            `${alias}: upgrade to ${recorded} still pending in the Safe (live: ${implementation}). Nothing written.`,
          )
        }
        return {address, implementation, proxyAdmin: await getProxyAdmin(ethers.provider, address)}
      }
      // Every core role must be deployed; post-launch periphery is included only once it is
      const required = (alias: string) => {
        if (!exists(alias)) throw new Error(`${instDir}: ${alias}.json missing from ${dir}`)
        return contract(alias)
      }
      const optional = (alias: string) => (exists(alias) ? contract(alias) : undefined)

      const peggedToken = await required(roles.PeggedToken)
      const treasuryEntry = await required(roles.Treasury)
      const gatewayEntry = await required(roles.Gateway)
      const stakingVault = await required(roles.StakingVault)
      const yieldDistributor = await required(roles.YieldDistributor)
      const yieldManager = await optional(roles.YieldManager)

      const token = contractAs<PeggedTokenReader>(await ethers.getContractAt(PEGGED_TOKEN_ABI, peggedToken.address))
      // A Treasury migration records the new Treasury before the Safe executes it, as an upgrade does
      const liveTreasury = await token.treasury()
      if (liveTreasury.toLowerCase() !== treasuryEntry.address.toLowerCase()) {
        throw new Error(
          `${roles.Treasury}: migration to ${treasuryEntry.address} still pending in the Safe (live: ` +
            `${liveTreasury}). Nothing written.`,
        )
      }
      const contracts: ReleaseManifest['contracts'] = {
        PeggedToken: {...peggedToken, name: await token.name(), symbol: await token.symbol()},
        Treasury: treasuryEntry,
        Gateway: gatewayEntry,
        StakingVault: stakingVault,
        YieldDistributor: yieldDistributor,
        ...(yieldManager ? {YieldManager: yieldManager} : {}),
      }

      // Not best-effort: an immutable manifest must never record an RPC failure as "no collateral"
      const whitelistedTokens: ReleaseManifest['whitelistedTokens'] = {}
      const oracles: Record<string, {address: string}> = {}
      const treasury = contractAs<TreasuryReader>(await ethers.getContractAt(TREASURY_ABI, treasuryEntry.address))
      for (const collateral of await treasury.whitelistedTokens()) {
        const cfg = await treasury.tokenConfig(collateral)
        const erc20 = contractAs<Erc20Reader>(await ethers.getContractAt(ERC20_ABI, collateral))
        whitelistedTokens[collateral] = {
          symbol: await erc20.symbol(),
          token: collateral,
          vault: cfg.vault,
          oracle: cfg.oracle,
          stalePeriod: cfg.stalePeriod.toNumber(),
        }
        const oracleAlias = deployedAliases[cfg.oracle.toLowerCase()]
        if (oracleAlias) oracles[oracleAlias] = {address: cfg.oracle}
      }

      const gateway = contractAs<GatewayReader>(await ethers.getContractAt(GATEWAY_ABI, gatewayEntry.address))

      const releaseData: ReleaseManifest = {
        version: release,
        ...(notes ? {notes} : {}),
        network,
        chainId: hre.network.config.chainId,
        instance: instDir,
        contracts,
        ...(Object.keys(oracles).length ? {oracles} : {}),
        whitelistedTokens,
        // The Gateway's owner is the Treasury's default admin (GOVERNOR); the e2e impersonates it for role grants
        governance: {owner: await gateway.owner()},
      }

      pending.push({
        file: `releases/${instDir}/${network}-${release}.json`,
        latest: `releases/${instDir}/${network}-latest.json`,
        data: releaseData,
      })
    }

    if (!pending.length) {
      throw new Error(`No deployed instances found for network '${network}'. Nothing written.`)
    }

    // Manifests are immutable: refuse before writing anything, so a multi-instance run never half-writes
    const taken = pending.filter(({file}) => fs.existsSync(file)).map(({file}) => file)
    if (taken.length) {
      throw new Error(`Release already exists, bump the version: ${taken.join(', ')}. Nothing written.`)
    }

    // A release cut for an older version (e.g. a backfill) must not move latest back
    const behind = pending.flatMap(({latest}) => {
      if (!fs.existsSync(latest)) return []
      const {version} = readJson<ReleaseManifest>(latest)
      return compareVersions(release, version) < 0 ? [`${latest} (${version})`] : []
    })
    if (behind.length) {
      throw new Error(`${release} is older than the latest release: ${behind.join(', ')}. Nothing written.`)
    }

    for (const {file, latest, data} of pending) {
      const json = `${JSON.stringify(data, null, 2)}\n`
      fs.mkdirSync(file.slice(0, file.lastIndexOf('/')), {recursive: true})
      fs.writeFileSync(file, json)
      fs.writeFileSync(latest, json)
      console.log(`Wrote ${file} (and ${latest})`)
    }
  })

module.exports = {}
