import {task} from 'hardhat/config'
import fs from 'fs'

/**
 * Generate a release manifest from the on-disk deploy artifacts.
 *
 * Output: releases/<instance>/<network>-<version>.json — the schema consumed by the e2e
 * suite (test/e2e/deployed-contracts.test.ts) and scripts/run-e2e-tests.sh:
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
 *     whitelistedTokens: { <token>: {token, vault, oracle, stalePeriod} },
 *     governance: { owner } }
 *
 * Nothing is hand-listed per instance. The five core aliases are DERIVED from a single
 * base prefix by convention; name/symbol come from the pegged-token constructor args;
 * proxy impl/proxyAdmin from the proxy/_ProxyAdmin deploy files; and price-feed adapters
 * surface as each whitelisted token's `oracle` (read on-chain, best-effort).
 *
 * Versioning convention: manifests are IMMUTABLE once cut - never regenerate an existing version.
 * Bump on every change to the deployed composition:
 *   major = core redeploy / treasury migration; minor = additive (new contract, new collateral);
 *   patch = in-place implementation upgrade or config-only change.
 * The release-to-release delta is mechanical:
 *   git diff --no-index releases/<inst>/<net>-<old>.json releases/<inst>/<net>-<new>.json
 *
 * Usage:
 *   npx hardhat create-release --release 1.0.0 --network ethereum            # all deployed instances
 *   npx hardhat create-release --release 1.0.0 --instance vesper-usd --network ethereum
 *   npx hardhat create-release --release 1.1.0 --notes "add YieldManager" --network ethereum
 */

// The ONLY per-instance config: releases/<dir> ↔ deployment-alias base prefix.
// Every contract alias derives from the base (e.g. VesperUSD → VesperUSDTreasury, S + base, …).
const INSTANCES: Record<string, string> = {
  'vesper-usd': 'VesperUSD',
  'vesper-btc': 'VesperBTC',
  'vesper-eth': 'VesperETH',
}

const readJson = (file: string) => JSON.parse(fs.readFileSync(file).toString())

/* eslint-disable @typescript-eslint/no-explicit-any */
task(
  'create-release',
  'Generate a release manifest (releases/<instance>/<network>-<version>.json) from deploy artifacts',
)
  .addParam('release', 'Release semantic version, e.g. 1.0.0')
  .addOptionalParam('instance', 'Limit to one instance dir (e.g. vesper-usd). Default: every deployed instance.')
  .addOptionalParam('notes', 'One-line change note stored in the manifest (what this release adds/changes)')
  .setAction(async ({release, instance, notes}, hre) => {
    const network = hre.network.name
    const dir = `./deployments/${network}`
    if (!fs.existsSync(dir)) {
      throw new Error(`No deployments found for network '${network}' (${dir}).`)
    }

    const exists = (alias: string) => fs.existsSync(`${dir}/${alias}.json`)
    const get = (alias: string) => readJson(`${dir}/${alias}.json`)

    if (instance && !INSTANCES[instance]) {
      throw new Error(`Unknown instance '${instance}'. Known: ${Object.keys(INSTANCES).join(', ')}`)
    }
    const targets = instance ? [instance] : Object.keys(INSTANCES)
    const written: string[] = []

    for (const instDir of targets) {
      const base = INSTANCES[instDir]

      // Derive the core aliases from the base prefix (naming convention).
      const roles = {
        PeggedToken: base,
        Treasury: `${base}Treasury`,
        Gateway: `${base}Gateway`,
        StakingVault: `S${base}`,
        YieldDistributor: `${base}YieldDistributor`,
      }

      // Deployed? The pegged-token deployment is the instance-unique marker.
      if (!exists(roles.PeggedToken)) {
        if (instance) {
          throw new Error(`Instance '${instDir}' is not deployed on '${network}' (${roles.PeggedToken}.json missing).`)
        }
        continue // auto mode: silently skip instances that aren't deployed
      }

      // address only, plus implementation/proxyAdmin iff a ProxyAdmin deploy exists (= upgradeable).
      const contract = (alias: string) => {
        const d = get(alias)
        if (exists(`${alias}_ProxyAdmin`)) {
          return {address: d.address, implementation: d.implementation, proxyAdmin: get(`${alias}_ProxyAdmin`).address}
        }
        return {address: d.address}
      }

      const pegged = get(roles.PeggedToken)
      const [name, symbol, owner] = pegged.args || [] // PeggedToken constructor: (name, symbol, owner)

      const contracts: any = {
        PeggedToken: {address: pegged.address, name, symbol},
        Treasury: contract(roles.Treasury),
        Gateway: contract(roles.Gateway),
        StakingVault: contract(roles.StakingVault),
        YieldDistributor: contract(roles.YieldDistributor),
      }

      // Optional post-launch periphery: include only when deployed
      if (exists(`${base}YieldManager`)) {
        contracts.YieldManager = contract(`${base}YieldManager`)
      }

      // whitelistedTokens — on-chain, best-effort. Each token's `oracle` IS its price-feed adapter,
      // so adapters need no separate listing. Empty until collateral is whitelisted (or no RPC).
      const whitelistedTokens: Record<string, any> = {}
      try {
        const treasury = await hre.ethers.getContractAt('Treasury', contracts.Treasury.address)
        for (const token of await treasury.whitelistedTokens()) {
          const cfg = await treasury.tokenConfig(token)
          whitelistedTokens[token] = {
            token,
            vault: cfg.vault,
            oracle: cfg.oracle,
            stalePeriod: cfg.stalePeriod.toNumber(),
          }
        }
      } catch {
        console.log(`  ${instDir}: could not read whitelisted tokens on-chain — leaving empty (none whitelisted yet?).`)
      }

      const releaseData = {
        version: release,
        ...(notes ? {notes} : {}),
        network,
        chainId: hre.network.config.chainId,
        instance: instDir,
        contracts,
        whitelistedTokens,
        // owner = GOVERNOR (the PeggedToken constructor's 3rd arg); the e2e impersonates it for role grants.
        governance: {owner},
      }

      const outDir = `releases/${instDir}`
      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, {recursive: true})
      }
      const releaseFile = `${outDir}/${network}-${release}.json`
      fs.writeFileSync(releaseFile, JSON.stringify(releaseData, null, 2))
      console.log(`Wrote ${releaseFile}`)
      written.push(instDir)
    }

    if (!written.length) {
      throw new Error(`No deployed instances found for network '${network}'. Nothing written.`)
    }
  })

export {}
