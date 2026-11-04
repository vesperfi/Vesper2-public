import {task} from 'hardhat/config'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import fs from 'fs'
import {getNetworkAddresses} from '../deploy/config'
import {readAs} from '../deploy/helpers/typed'
import {TxBuilderTransaction} from './helpers/safe-tx-builder'

/**
 * Governance handoff task.
 *
 * Transfers *governance* authority of one or more instances (USDv / ETHv / BTCv) to the
 * GOVERNOR Safe. Governance == the contracts' owner / DEFAULT_ADMIN / ProxyAdmin owner only.
 * Operational roles (Treasury KEEPER/MAINTAINER/UMM, YieldDistributor DISTRIBUTOR) are NOT
 * touched — the Safe, once it holds DEFAULT_ADMIN, can grant/revoke those itself later.
 *
 * This is a standalone task, deliberately NOT a deploy script, so a bare `hardhat deploy`
 * can never trigger it.
 *
 * Per instance it moves 7 authority points:
 *   - PeggedToken.owner          Ownable2Step            (transferOwnership -> Safe acceptOwnership)
 *   - StakingVault.owner         Ownable2StepUpgradeable (transferOwnership -> Safe acceptOwnership)
 *   - Treasury DEFAULT_ADMIN     DefaultAdminRules, 3-day delay      (beginDefaultAdminTransfer -> [delay] -> accept)
 *   - YieldDistributor ADMIN     DefaultAdminRules, delay            (beginDefaultAdminTransfer -> [delay] -> accept)
 *   - Gateway ProxyAdmin.owner   Ownable, 1-step         (transferOwnership, immediate)
 *   - StakingVault ProxyAdmin    Ownable, 1-step         (transferOwnership, immediate)
 *   - YieldDistributor ProxyAdmin Ownable, 1-step        (transferOwnership, immediate)
 *
 * Phases:
 *   --phase initiate  Signed by the current owner EOA. Begins the 2-step transfers and completes
 *                     the 1-step ProxyAdmin transfers. Idempotent. Supports --dry-run.
 *   --phase accept    Emits a Gnosis Safe Transaction Builder JSON (accept side) for the Safe to
 *                     import & execute — acceptOwnership() x2 + acceptDefaultAdminTransfer() x2.
 *                     DefaultAdminRules accepts only succeed after the on-chain delay elapses.
 *   --phase verify    Reads on-chain state and prints a green/red checklist for all 7 points.
 *
 * Examples:
 *   npx hardhat handoff --phase verify --network ethereum
 *   npx hardhat handoff --phase initiate --instance vesper-usd --dry-run --network ethereum
 *   npx hardhat handoff --phase initiate --instance all --network ethereum
 *   npx hardhat handoff --phase accept --instance all --network ethereum
 */

const ZERO = '0x0000000000000000000000000000000000000000'

// instance dir -> deploy alias base prefix (mirrors tasks/create-release.ts)
const INSTANCES: Record<string, string> = {
  'vesper-usd': 'VesperUSD',
  'vesper-btc': 'VesperBTC',
  'vesper-eth': 'VesperETH',
}

type Kind = 'ownable2step' | 'defaultAdmin' | 'ownable'
interface Point {
  kind: Kind
  alias: string
  label: string
}

// The 7 governance points for an instance, ProxyAdmins LAST (keep upgrade power on the EOA
// until the owner/admin transfers are initiated).
const pointsFor = (base: string): Point[] => [
  {kind: 'ownable2step', alias: base, label: 'PeggedToken owner'},
  {kind: 'ownable2step', alias: `S${base}`, label: 'StakingVault owner'},
  {kind: 'defaultAdmin', alias: `${base}Treasury`, label: 'Treasury DEFAULT_ADMIN'},
  {kind: 'defaultAdmin', alias: `${base}YieldDistributor`, label: 'YieldDistributor DEFAULT_ADMIN'},
  {kind: 'ownable', alias: `${base}Gateway_ProxyAdmin`, label: 'Gateway ProxyAdmin'},
  {kind: 'ownable', alias: `S${base}_ProxyAdmin`, label: 'StakingVault ProxyAdmin'},
  {kind: 'ownable', alias: `${base}YieldDistributor_ProxyAdmin`, label: 'YieldDistributor ProxyAdmin'},
]

const eq = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase()

// Resolve the target Safe: explicit --safe wins, else config GNOSIS_SAFE_ADDRESS (nonzero), else GOVERNOR.
const resolveTarget = async (hre: HardhatRuntimeEnvironment, safeArg?: string): Promise<string> => {
  const chainId = hre.network.config.chainId ?? Number(await hre.getChainId())
  const cfg = getNetworkAddresses(chainId)
  const picked = safeArg || (cfg.GNOSIS_SAFE_ADDRESS !== ZERO ? cfg.GNOSIS_SAFE_ADDRESS : cfg.GOVERNOR)
  if (!picked || picked === ZERO) {
    throw new Error(
      'No handoff target. Set GNOSIS_SAFE_ADDRESS (or GOVERNOR) in deploy/config.ts for this chain, or pass --safe <address>.',
    )
  }
  return hre.ethers.utils.getAddress(picked)
}

// Which instances to act on: explicit, or every one whose PeggedToken artifact exists on this network.
const resolveInstances = (hre: HardhatRuntimeEnvironment, instanceArg?: string): string[] => {
  const dir = `./deployments/${hre.network.name}`
  const deployed = (base: string) => fs.existsSync(`${dir}/${base}.json`)
  if (instanceArg && instanceArg !== 'all') {
    if (!INSTANCES[instanceArg])
      throw new Error(`Unknown instance '${instanceArg}'. Known: ${Object.keys(INSTANCES).join(', ')}, all`)
    if (!deployed(INSTANCES[instanceArg]))
      throw new Error(`Instance '${instanceArg}' not deployed on '${hre.network.name}'.`)
    return [instanceArg]
  }
  return Object.keys(INSTANCES).filter((i) => deployed(INSTANCES[i]))
}

// --- current-holder reads (via hardhat-deploy's saved ABIs) ---
const currentHolder = (hre: HardhatRuntimeEnvironment, p: Point): Promise<string> =>
  readAs<string>(hre, p.alias, p.kind === 'defaultAdmin' ? 'defaultAdmin' : 'owner')

const pending = async (hre: HardhatRuntimeEnvironment, p: Point): Promise<string> => {
  if (p.kind === 'ownable2step') return readAs<string>(hre, p.alias, 'pendingOwner')
  if (p.kind === 'defaultAdmin') return (await readAs<{newAdmin: string}>(hre, p.alias, 'pendingDefaultAdmin')).newAdmin
  return ZERO // plain Ownable is single-step: no pending state
}

interface HandoffArgs {
  phase: string
  instance?: string
  safe?: string
  dryRun: boolean
}

task('handoff', 'Transfer instance governance (owners, DEFAULT_ADMINs, ProxyAdmins) to the Safe/GOVERNOR')
  .addParam('phase', 'initiate | accept | verify')
  .addOptionalParam('instance', `${Object.keys(INSTANCES).join(' | ')} | all (default: all deployed)`)
  .addOptionalParam('safe', 'Target owner (Safe). Default: config GNOSIS_SAFE_ADDRESS || GOVERNOR')
  .addFlag('dryRun', 'Print planned actions without sending (initiate only)')
  .setAction(async ({phase, instance, safe, dryRun}: HandoffArgs, hre) => {
    if (!['initiate', 'accept', 'verify'].includes(phase)) {
      throw new Error(`--phase must be initiate | accept | verify (got '${phase}')`)
    }
    const {ethers, deployments} = hre
    const {execute, get, catchUnknownSigner} = deployments
    const target = await resolveTarget(hre, safe)
    const instances = resolveInstances(hre, instance)

    console.log(`\nHandoff (${phase}) on '${hre.network.name}'  →  target ${target}`)
    if ((await ethers.provider.getCode(target)) === '0x') {
      console.log(`  ⚠ target ${target} has no code — if it is a Safe it must be deployed to accept ownership.`)
    }
    console.log(`  Instances: ${instances.join(', ') || '(none deployed)'}\n`)

    for (const inst of instances) {
      const base = INSTANCES[inst]
      const points = pointsFor(base)
      console.log(`── ${inst} (${base}) ──`)

      if (phase === 'verify') {
        for (const p of points) {
          const holder = await currentHolder(hre, p)
          const pend = await pending(hre, p)
          const done = eq(holder, target)
          const awaiting = !done && eq(pend, target)
          const mark = done ? '✓' : awaiting ? '⧗' : '✗'
          const note = done ? 'held by Safe' : awaiting ? 'initiated — awaiting accept' : `held by ${holder}`
          console.log(`  ${mark} ${p.label.padEnd(28)} ${note}`)
        }
        console.log('')
        continue
      }

      if (phase === 'accept') {
        const txs: TxBuilderTransaction[] = []
        for (const p of points) {
          if (p.kind === 'ownable') continue // 1-step, no accept
          const holder = await currentHolder(hre, p)
          if (eq(holder, target)) continue // already accepted
          if (!eq(await pending(hre, p), target)) {
            console.log(`  – ${p.label}: not initiated to Safe yet (run --phase initiate first) — skipping`)
            continue
          }
          const method = p.kind === 'ownable2step' ? 'acceptOwnership' : 'acceptDefaultAdminTransfer'
          // Typed contractMethod form so the Safe Transaction Builder decodes and labels the call.
          // Raw `data` + contractMethod:null renders as "Custom hex data" in the Safe UI. Both
          // methods are zero-arg, so no inputs/values are needed.
          txs.push({
            to: (await get(p.alias)).address,
            value: '0',
            data: null,
            contractMethod: {inputs: [], name: method, payable: false},
            contractInputsValues: null,
          })
          console.log(`  + ${p.label}: ${method}()`)
        }
        if (txs.length === 0) {
          console.log('  nothing to accept.\n')
          continue
        }
        const chainId = hre.network.config.chainId ?? Number(await hre.getChainId())
        const batch = {
          version: '1.0',
          chainId: String(chainId),
          createdAt: Date.now(),
          meta: {name: `Vesper handoff accept — ${inst}`, description: `Accept governance handoff to ${target}`},
          transactions: txs,
        }
        fs.mkdirSync('./handoff', {recursive: true})
        const out = `./handoff/${hre.network.name}-${inst}-accept.json`
        fs.writeFileSync(out, JSON.stringify(batch, null, 2))
        console.log(`  → Safe Transaction Builder batch written: ${out}`)
        console.log(
          `    Import into the Safe (${target}) UI, sign & execute. DefaultAdminRules accepts only succeed after the delay.\n`,
        )
        continue
      }

      // phase === 'initiate'
      for (const p of points) {
        const holder = await currentHolder(hre, p)
        if (eq(holder, target)) {
          console.log(`  ✓ ${p.label}: already held by Safe — skip`)
          continue
        }
        if (p.kind !== 'ownable' && eq(await pending(hre, p), target)) {
          console.log(`  ⧗ ${p.label}: already initiated (awaiting accept) — skip`)
          continue
        }
        const method =
          p.kind === 'ownable2step'
            ? 'transferOwnership'
            : p.kind === 'defaultAdmin'
              ? 'beginDefaultAdminTransfer'
              : 'transferOwnership'
        if (dryRun) {
          console.log(`  ⇢ WOULD ${method}(${target}) on ${p.label} (from ${holder})`)
          continue
        }
        const unknown = await catchUnknownSigner(() => execute(p.alias, {from: holder, log: true}, method, target), {
          log: true,
        })
        if (unknown) {
          console.log(`  ⚠ ${p.label}: ${method} could not be signed by ${holder} here (deferred). Wrong network/key?`)
        } else {
          const suffix = p.kind === 'ownable' ? '(done)' : '(awaiting Safe accept)'
          console.log(`  ✓ ${p.label}: ${method}(${target}) ${suffix}`)
        }
      }
      console.log('')
    }

    if (phase === 'initiate') {
      console.log(
        'Next: after the 3-day DefaultAdminRules delay, run `--phase accept` and execute the batch in the Safe.',
      )
    }
  })
