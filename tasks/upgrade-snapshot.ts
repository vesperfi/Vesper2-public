import fs from 'fs'
import chalk from 'chalk'
import {task, types} from 'hardhat/config'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {BigNumber, Contract} from 'ethers'
import {NetworkAddresses} from '../deploy/config'
import {getImplementation, getProxyAdmin} from '../deploy/helpers/eip1967'
import {callAs} from '../deploy/helpers/typed'
import {OWNABLE_ABI, TREASURY_ABI} from '../deploy/helpers/abis'
import {InstanceAliases, deployedInstances, deployedProxyAliases} from './helpers/instances'

// Minimal ABIs so the same snapshot can be read through the live and the upgraded implementation
const TOKEN_ABI = [
  'function totalSupply() view returns (uint256)',
  'function gateway() view returns (address)',
  'function treasury() view returns (address)',
  'function getBlacklistedAddresses() view returns (address[])',
]
const GATEWAY_ABI = [
  'function NAME() view returns (string)',
  'function owner() view returns (address)',
  'function treasury() view returns (address)',
  'function mintLimit() view returns (uint256)',
  'function amoSupply() view returns (uint256)',
  'function withdrawalDelay() view returns (uint256)',
  'function withdrawalDelayEnabled() view returns (bool)',
  'function getInstantRedeemWhitelist() view returns (address[])',
  'function mintFee(address) view returns (uint256)',
  'function redeemFee(address) view returns (uint256)',
  'function pegBand(address) view returns (uint256)',
  'function getRedeemRequest(address) view returns (uint256 amountLocked, uint256 claimableAt)',
  'function maxMint() view returns (uint256)',
  'function maxWithdraw(address) view returns (uint256)',
]
const VAULT_ABI = [
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function asset() view returns (address)',
  'function totalSupply() view returns (uint256)',
  'function owner() view returns (address)',
  'function pendingOwner() view returns (address)',
  'function yieldDistributor() view returns (address)',
  'function vaultRewards() view returns (address)',
  'function feeCollector() view returns (address)',
  'function withdrawFee() view returns (uint256)',
  'function cooldownDuration() view returns (uint256)',
  'function cooldownEnabled() view returns (bool)',
  'function totalAssetsInCooldown() view returns (uint256)',
  'function nextRequestId() view returns (uint256)',
  'function instantWithdrawWhitelist(address) view returns (bool)',
  'function balanceOf(address) view returns (uint256)',
  'function totalAssets() view returns (uint256)',
  'function convertToAssets(uint256) view returns (uint256)',
]
const DISTRIBUTOR_ABI = [
  'function asset() view returns (address)',
  'function vault() view returns (address)',
  'function yieldDuration() view returns (uint256)',
  'function periodFinish() view returns (uint256)',
  'function rewardRate() view returns (uint256)',
  'function lastUpdateTime() view returns (uint256)',
  'function defaultAdmin() view returns (address)',
  'function defaultAdminDelay() view returns (uint48)',
  'function pendingDefaultAdmin() view returns (address newAdmin, uint48 schedule)',
  'function DISTRIBUTOR_ROLE() view returns (bytes32)',
  'function hasRole(bytes32,address) view returns (bool)',
  'function pendingYield() view returns (uint256)',
]
const DEFAULT_ADMIN_ROLE = '0x0000000000000000000000000000000000000000000000000000000000000000'

// Accounts that hold or held a role or whitelist entry but are not discoverable on-chain (membership mappings are
// not enumerable). Collected from RoleGranted / InstantWithdrawWhitelistUpdated events; keep in sync with
// `_knownAccounts()` in test/fork/Upgrade.fork.t.sol.
const KNOWN_ACCOUNTS = [
  '0x26D4333E2E5572A5609ddEDd65748F8F237042D9', // deployer, still a Treasury keeper/maintainer and distributor
  '0xdf826ff6518e609E4cEE86299d40611C148099d5', // Treasury keeper/maintainer and distributor (both stacks)
  '0x421382cf4e6eB73663ABb6d011d60Be66F126553', // Treasury keeper, former UMM and distributor (both stacks)
  '0x09d839F715681bA49AA20b956fB21f1B687E2a9B', // sVesperUSD instant withdrawer (Safe nonce #1181)
  '0x3054727808624f279Bc4A60584ED6F0e80F8BAaa', // sVesperETH instant withdrawer (Safe nonce #1181)
]

// Plain, diffable JSON: what the snapshot file holds
type Json = string | number | boolean | null | Json[] | {[key: string]: Json}

// Turns ethers results (BigNumbers, Result arrays with named keys) into plain, diffable JSON
const toJson = (value: unknown): Json => {
  if (BigNumber.isBigNumber(value)) return value.toString()
  if (Array.isArray(value)) {
    const named = Object.keys(value).filter((k) => isNaN(Number(k)))
    if (named.length) {
      const record = value as unknown as Record<string, unknown>
      return Object.fromEntries(named.map((k): [string, Json] => [k, toJson(record[k])]))
    }
    return value.map(toJson)
  }
  // Anything else ethers returns here is a primitive: an address or bytes string, a small integer, a boolean
  return value as Json
}

const REVERTED = 'REVERTED'

type BlockTag = number | 'latest'

/**
 * Reads at one block. `call` must succeed, as must `callTyped`, which keeps the ethers type for values that feed
 * other reads; `read` records a revert as REVERTED so a getter missing on one implementation shows up as a diff
 * instead of aborting the snapshot. ethers reports most failed `eth_call`s as
 * CALL_EXCEPTION, including RPC errors such as timeouts, so those are recorded as REVERTED too. That can only fail a
 * compare, never pass one: REVERTED differs from any real value, can't be allowed, and fails when on both sides.
 */
const makeReader = (blockTag: BlockTag) => {
  const callTyped = <T>(contract: Contract, method: string, ...args: unknown[]) =>
    callAs<T>(contract, method, ...args, {blockTag})
  const call = async (contract: Contract, method: string, ...args: unknown[]): Promise<Json> =>
    toJson(await callTyped<unknown>(contract, method, ...args))
  const read = async (contract: Contract, method: string, ...args: unknown[]): Promise<Json> => {
    try {
      return await call(contract, method, ...args)
    } catch (error) {
      if ((error as {code?: string}).code === 'CALL_EXCEPTION') return REVERTED
      throw error
    }
  }
  const readAll = async (contract: Contract, methods: string[]) =>
    Object.fromEntries(
      await Promise.all(methods.map(async (m): Promise<[string, Json]> => [m, await read(contract, m)])),
    )
  return {blockTag, callTyped, call, read, readAll}
}

type Reader = ReturnType<typeof makeReader>

const perAccount = async <T>(accounts: string[], fn: (account: string) => Promise<T>): Promise<Record<string, T>> =>
  Object.fromEntries(await Promise.all(accounts.map(async (a): Promise<[string, T]> => [a, await fn(a)])))

/**
 * Accounts whose roles and whitelist flags are recorded. Membership mappings are not enumerable on-chain, so this is
 * every account the protocol is known to grant something to: governance, keepers/managers, the Gateway's (enumerable)
 * instant-redeem whitelist, and any extra accounts passed in.
 */
const candidateAccounts = async (hre: HardhatRuntimeEnvironment, {callTyped}: Reader, extra: string[]) => {
  const {getAddress} = hre.ethers.utils
  const accounts = new Set<string>([...KNOWN_ACCOUNTS, ...extra].map((a) => getAddress(a)))
  const {chainId} = await hre.ethers.provider.getNetwork()
  const config = NetworkAddresses[chainId] ?? {}
  for (const key of ['GOVERNOR', 'GNOSIS_SAFE_ADDRESS']) if (config[key]) accounts.add(getAddress(config[key]))
  for (const {Gateway: gateway, YieldManager: yieldManager} of Object.values(await deployedInstances(hre))) {
    const ym = await hre.deployments.getOrNull(yieldManager)
    if (ym) accounts.add(getAddress(ym.address))
    const gw = new Contract((await hre.deployments.get(gateway)).address, GATEWAY_ABI, hre.ethers.provider)
    // Not `read`: a reverted whitelist would silently shrink the accounts every other check covers
    for (const account of await callTyped<string[]>(gw, 'getInstantRedeemWhitelist')) accounts.add(getAddress(account))
  }
  accounts.delete(hre.ethers.constants.AddressZero)
  return [...accounts].sort()
}

const snapshotStack = async (
  hre: HardhatRuntimeEnvironment,
  {blockTag, callTyped, read, readAll}: Reader,
  aliases: InstanceAliases,
  accounts: string[],
) => {
  const {provider} = hre.ethers
  const at = async (alias: string, abi: string[]) =>
    new Contract((await hre.deployments.get(alias)).address, abi, provider)
  const token = await at(aliases.PeggedToken, TOKEN_ABI)
  // The token's own Treasury, not the artifact: while a migration is pending the artifact is the new, empty one
  const treasury = new Contract(await callTyped<string>(token, 'treasury'), TREASURY_ABI, provider)
  const gateway = await at(aliases.Gateway, GATEWAY_ABI)
  const vault = await at(aliases.StakingVault, VAULT_ABI)
  const distributor = await at(aliases.YieldDistributor, DISTRIBUTOR_ABI)

  // Inputs to the other reads must exist: a revert here would silently drop whole sections
  const tokens = await callTyped<string[]>(treasury, 'whitelistedTokens')
  const treasuryRoles = {
    DEFAULT_ADMIN_ROLE,
    KEEPER_ROLE: await callTyped<string>(treasury, 'KEEPER_ROLE'),
    UMM_ROLE: await callTyped<string>(treasury, 'UMM_ROLE'),
    MAINTAINER_ROLE: await callTyped<string>(treasury, 'MAINTAINER_ROLE'),
  }
  const distributorRole = await callTyped<string>(distributor, 'DISTRIBUTOR_ROLE')
  // The peg band moves from the Gateway to the Treasury with the migration. Read where it lives at this block, under
  // a key naming neither, so a compare across the move sees the band pricing uses rather than a getter appearing
  const migrated = (await getImplementation(provider, treasury.address, blockTag)) !== hre.ethers.constants.AddressZero
  const bands = migrated ? treasury : gateway
  const decimals = await callTyped<number>(vault, 'decimals')

  // `state` is what an upgrade must never change; `derived` depends on prices/time and is reported for review
  const state = {
    token: await readAll(token, ['totalSupply', 'gateway', 'treasury', 'getBlacklistedAddresses']),
    pegBand: await perAccount(tokens, (t) => read(bands, 'pegBand', t)),
    treasury: {
      ...(await readAll(treasury, ['NAME', 'gateway', 'swapper', 'priceTolerance', 'defaultAdmin'])),
      whitelistedTokens: tokens,
      tokenConfig: await perAccount(tokens, (t) => read(treasury, 'tokenConfig', t)),
      roles: Object.fromEntries(
        await Promise.all(
          Object.entries(treasuryRoles).map(async ([name, role]): Promise<[string, Record<string, Json>]> => [
            name,
            await perAccount(accounts, (a) => read(treasury, 'hasRole', role, a)),
          ]),
        ),
      ),
    },
    gateway: {
      ...(await readAll(gateway, [
        'NAME',
        'owner',
        'treasury',
        'mintLimit',
        'amoSupply',
        'withdrawalDelay',
        'withdrawalDelayEnabled',
        'getInstantRedeemWhitelist',
      ])),
      fees: await perAccount(tokens, async (t) => ({
        mintFee: await read(gateway, 'mintFee', t),
        redeemFee: await read(gateway, 'redeemFee', t),
      })),
      redeemRequests: await perAccount(accounts, (a) => read(gateway, 'getRedeemRequest', a)),
    },
    vault: {
      ...(await readAll(vault, [
        'name',
        'symbol',
        'decimals',
        'asset',
        'totalSupply',
        'owner',
        'pendingOwner',
        'yieldDistributor',
        'vaultRewards',
        'feeCollector',
        'withdrawFee',
        'cooldownDuration',
        'cooldownEnabled',
        'totalAssetsInCooldown',
        'nextRequestId',
      ])),
      instantWithdrawWhitelist: await perAccount(accounts, (a) => read(vault, 'instantWithdrawWhitelist', a)),
      balances: await perAccount(accounts, (a) => read(vault, 'balanceOf', a)),
    },
    distributor: {
      ...(await readAll(distributor, [
        'asset',
        'vault',
        'yieldDuration',
        'periodFinish',
        'rewardRate',
        'lastUpdateTime',
        'defaultAdmin',
        'defaultAdminDelay',
        'pendingDefaultAdmin',
      ])),
      distributors: await perAccount(accounts, (a) => read(distributor, 'hasRole', distributorRole, a)),
    },
  }

  const derived = {
    treasury: {
      reserve: await read(treasury, 'reserve'),
      withdrawable: await perAccount(tokens, (t) => read(treasury, 'withdrawable', t)),
      prices: await perAccount(tokens, (t) => read(treasury, 'getPrice', t)),
    },
    gateway: {
      maxMint: await read(gateway, 'maxMint'),
      maxWithdraw: await perAccount(tokens, (t) => read(gateway, 'maxWithdraw', t)),
    },
    vault: {
      totalAssets: await read(vault, 'totalAssets'),
      sharePrice: await read(vault, 'convertToAssets', hre.ethers.BigNumber.from(10).pow(decimals)),
    },
    distributor: {pendingYield: await read(distributor, 'pendingYield')},
  }

  return {state, derived}
}

type StackSnapshot = Awaited<ReturnType<typeof snapshotStack>>

const takeSnapshot = async (hre: HardhatRuntimeEnvironment, blockTag: BlockTag, extraAccounts: string[]) => {
  const {provider} = hre.ethers
  const reader = makeReader(blockTag)
  const block = await provider.getBlock(blockTag)
  if (!block) throw new Error(`Block ${blockTag} does not exist on ${hre.network.name} (not mined yet?)`)
  const proxies: Record<string, {address: string; implementation: string; admin: string; adminOwner: Json}> = {}
  for (const alias of await deployedProxyAliases(hre)) {
    const {address} = await hre.deployments.get(alias)
    const admin = await getProxyAdmin(provider, address, blockTag)
    proxies[alias] = {
      address,
      implementation: await getImplementation(provider, address, blockTag),
      admin,
      adminOwner: await reader.call(new Contract(admin, OWNABLE_ABI, provider), 'owner'),
    }
  }

  const accounts = await candidateAccounts(hre, reader, extraAccounts)
  const stacks: Record<string, StackSnapshot> = {}
  for (const [name, aliases] of Object.entries(await deployedInstances(hre))) {
    stacks[name] = await snapshotStack(hre, reader, aliases, accounts)
  }

  return {network: hre.network.name, block: block.number, timestamp: block.timestamp, accounts, proxies, stacks}
}

type Snapshot = Awaited<ReturnType<typeof takeSnapshot>>

// A baseline is a snapshot this task wrote, read back as such
const readSnapshot = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as Snapshot

// Flattens to `a.b.c -> value` so diffs point at the exact field
const flatten = (value: unknown, prefix = '', out: Record<string, string> = {}) => {
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>))
      flatten(v, prefix ? `${prefix}.${k}` : k, out)
  } else {
    out[prefix] = JSON.stringify(value)
  }
  return out
}

const diff = (before: unknown, after: unknown) => diffFlat(flatten(before), flatten(after))

const diffFlat = (a: Record<string, string>, b: Record<string, string>) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((k) => a[k] !== b[k])
    .map((k) => ({key: k, before: a[k] ?? '<missing>', after: b[k] ?? '<missing>'}))

// `*` matches within one key segment, `**` across segments: `vesper-usd.gateway.fees.*.mintFee`, `vesper-eth.treasury.roles.**`
const globToRegExp = (glob: string) =>
  new RegExp(
    `^${glob
      .split('**')
      .map((part) =>
        part
          .split('*')
          .map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
          .join('[^.]*'),
      )
      .join('.*')}$`,
  )

interface SnapshotArgs {
  out?: string
  compare?: string
  accounts?: string
  allow?: string
  block?: number
}

task(
  'upgrade-snapshot',
  'Snapshot Vesper2 proxies and state; with --compare, fail if anything but implementations changed',
)
  .addOptionalParam('out', 'Write the snapshot JSON to this file')
  .addOptionalParam('compare', 'Snapshot JSON taken before the upgrade, to compare the current state against')
  .addOptionalParam('accounts', 'Comma separated extra accounts to record roles, whitelists and balances for')
  .addOptionalParam(
    'allow',
    'With --compare, comma separated key globs of expected changes (e.g. config calls in the same Safe batch)',
  )
  .addOptionalParam(
    'block',
    'Block to read at (default: latest). On mainnet, compare the block before the Safe execution with its block',
    undefined,
    types.int,
  )
  .setAction(async ({out, compare, accounts, allow, block}: SnapshotArgs, hre) => {
    if (allow && !compare) throw new Error('--allow only applies with --compare')
    const before = compare ? readSnapshot(compare) : undefined
    const extraAccounts: string[] = accounts ? accounts.split(',') : []
    // Read the same accounts as the baseline so new candidates don't show up as diffs
    if (before) extraAccounts.push(...before.accounts)
    const snapshot = await takeSnapshot(hre, block ?? 'latest', extraAccounts)

    if (out) {
      fs.writeFileSync(out, `${JSON.stringify(snapshot, null, 2)}\n`)
      console.log(`Snapshot of block ${snapshot.block} written to ${out}`)
    }
    if (!before) {
      if (!out) console.log(JSON.stringify(snapshot, null, 2))
      return
    }

    // The baseline is also read back at its block for new accounts, so it must come from this chain and precede it
    if (before.network !== hre.network.name) {
      throw new Error(`${compare} was taken on ${before.network}, not ${hre.network.name}`)
    }
    if (before.block > snapshot.block) {
      throw new Error(`${compare} is from block ${before.block}, after the compared block ${snapshot.block}`)
    }
    console.log(`Comparing block ${before.block} (${compare}) with block ${snapshot.block}`)

    // Accounts found only after the upgrade (e.g. one added to the Gateway whitelist, or in a dry run a newly deployed
    // YieldManager) have no values in the baseline, so read them at the baseline's block: a role or whitelist entry
    // they gained in between is then a change like any other
    const baselineAccounts = new Set<string>(before.accounts)
    const newAccounts = snapshot.accounts.filter((a) => !baselineAccounts.has(a))
    const reread = newAccounts.length ? await takeSnapshot(hre, before.block, newAccounts) : undefined
    const touchesNewAccount = (key: string) => key.split('.').some((part) => newAccounts.includes(part))
    const baselineState = (name: string) => {
      const a = flatten(before.stacks[name].state)
      if (reread) {
        for (const [key, value] of Object.entries(flatten(reread.stacks[name].state))) {
          if (!(key in a) && touchesNewAccount(key)) a[key] = value
        }
      }
      return a
    }

    const upgraded = diff(before.proxies, snapshot.proxies)
    const unexpectedProxyChanges = upgraded.filter((d) => !d.key.endsWith('.implementation'))
    const stacks = Object.keys(before.stacks)
    const stateChanges = stacks.flatMap((name) =>
      diffFlat(baselineState(name), flatten(snapshot.stacks[name].state)).map((d) => ({...d, key: `${name}.${d.key}`})),
    )
    const derivedChanges = stacks.flatMap((name) =>
      diff(before.stacks[name].derived, snapshot.stacks[name].derived).map((d) => ({...d, key: `${name}.${d.key}`})),
    )

    const print = (d: {key: string; before: string; after: string}) => `    ${d.key}: ${d.before} -> ${d.after}`
    console.log(chalk.bold('\nUpgraded implementations:'))
    console.log(
      upgraded
        .filter((d) => d.key.endsWith('.implementation'))
        .map(print)
        .join('\n') || '    (none)',
    )
    console.log(chalk.bold('\nPrice/time dependent values (review, not enforced):'))
    console.log(derivedChanges.map(print).join('\n') || '    (unchanged)')
    if (newAccounts.length) {
      console.log(chalk.bold(`\nNew accounts, compared with their values at block ${before.block}:`))
      console.log(newAccounts.map((a) => `    ${a}`).join('\n'))
    }

    // A value that reverts on both sides compares equal and proves nothing, so it fails too. A revert on one side
    // only is already a state change.
    const revertedValue = JSON.stringify(REVERTED)
    const reverted = stacks.flatMap((name) => {
      const a = baselineState(name)
      const b = flatten(snapshot.stacks[name].state)
      return Object.keys(a)
        .filter((key) => a[key] === revertedValue && b[key] === a[key])
        .map((key) => ({key: `${name}.${key}`, before: REVERTED, after: REVERTED}))
    })

    // Only stack state can be expected to change. Proxy admins and their owners never can, and neither can a value
    // that reverts on either side: a getter that starts or stops reverting is what the compare exists to catch.
    const allowed = (allow ?? '')
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean)
      .map((glob) => ({glob, regExp: globToRegExp(glob)}))
    const allowable = stateChanges.filter((d) => d.before !== revertedValue && d.after !== revertedValue)
    const matches = (d: {key: string}) => allowed.some(({regExp}) => regExp.test(d.key))
    const expected = new Set(allowable.filter(matches))
    const changes = [...unexpectedProxyChanges, ...stateChanges]
    // An expected change that did not happen means a typo or a config call that never ran, so it fails too
    const unmatched = allowed
      .filter(({regExp}) => !allowable.some((d) => regExp.test(d.key)))
      .map(({glob}) => ({key: `--allow ${glob}`, before: 'expected a change it may cover', after: 'none'}))
    if (allowed.length) {
      console.log(chalk.bold('\nExpected changes (--allow):'))
      console.log([...expected].map(print).join('\n') || '    (none)')
    }

    const failures = [...changes.filter((d) => !expected.has(d)), ...reverted, ...unmatched]
    if (failures.length) {
      console.log(chalk.red.bold('\nUnexpected changes:'))
      console.log(chalk.red(failures.map(print).join('\n')))
      throw new Error(`${failures.length} values changed besides implementations`)
    }
    console.log(chalk.green(`\n✓ Only implementations changed${expected.size ? ', plus the expected changes' : ''}`))
  })

module.exports = {}
