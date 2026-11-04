import {task} from 'hardhat/config'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import fs from 'fs'
import {callAs, readAs} from '../deploy/helpers/typed'
import {TxBuilderTransaction} from './helpers/safe-tx-builder'

/**
 * Manage operational roles on one or more instances (grant / revoke / renounce).
 *
 * Standalone task — never runs during `hardhat deploy`. Idempotent, discovery-driven, --dry-run.
 * Accepts multiple roles AND multiple accounts in one call.
 *
 * Signer: grant/revoke are sent by the current DEFAULT_ADMIN; renounce by the account itself.
 * If that signer isn't available locally (e.g. DEFAULT_ADMIN is the governance Safe after handoff),
 * the calls are collected into a Safe Transaction Builder JSON (typed, decodable) at
 * ./handoff/<network>-roles-<action>.json — import → sign → execute in the Safe UI.
 *
 * Roles by contract (name → contract inferred automatically):
 *   Treasury:          KEEPER_ROLE, MAINTAINER_ROLE, UMM_ROLE
 *   YieldDistributor:  DISTRIBUTOR_ROLE
 * DEFAULT_ADMIN_ROLE is refused here — it's the 2-step delayed transfer; use the `handoff` task.
 *
 * Examples:
 *   npx hardhat roles --role KEEPER_ROLE,UMM_ROLE,DISTRIBUTOR_ROLE --account 0xbot --instance all --network ethereum
 *   npx hardhat roles --role KEEPER_ROLE --account 0xa,0xb --instance vesper-usd --dry-run --network ethereum
 *   npx hardhat roles --action revoke --role MAINTAINER_ROLE --account 0x26D4… --instance all --network ethereum
 *   npx hardhat roles --action renounce --role KEEPER_ROLE --account 0x26D4… --instance all --network ethereum
 *   npx hardhat roles --role 0x1234… --on Treasury --account 0xabc --network ethereum   # raw bytes32 role
 */

const INSTANCES: Record<string, string> = {
  'vesper-usd': 'VesperUSD',
  'vesper-btc': 'VesperBTC',
  'vesper-eth': 'VesperETH',
}

type ContractKind = 'Treasury' | 'YieldDistributor'

// Named role → which contract owns it (so callers usually don't need --on).
const ROLE_CONTRACT: Record<string, ContractKind> = {
  KEEPER_ROLE: 'Treasury',
  MAINTAINER_ROLE: 'Treasury',
  UMM_ROLE: 'Treasury',
  DISTRIBUTOR_ROLE: 'YieldDistributor',
}

const ZERO32 = `0x${'0'.repeat(64)}`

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

interface RolesArgs {
  action: string
  role: string
  account: string
  on?: string
  instance?: string
  dryRun: boolean
}

task('roles', 'Grant / revoke / renounce role(s) on Treasury or YieldDistributor across instances')
  .addOptionalParam('action', 'grant | revoke | renounce (default: grant)', 'grant')
  .addParam(
    'role',
    'Comma-separated role name(s) (KEEPER_ROLE, MAINTAINER_ROLE, UMM_ROLE, DISTRIBUTOR_ROLE) or raw 0x<bytes32>',
  )
  .addParam('account', 'Comma-separated address(es)')
  .addOptionalParam('on', 'Treasury | YieldDistributor (only needed for a raw 0x role id)')
  .addOptionalParam('instance', `${Object.keys(INSTANCES).join(' | ')} | all (default: all deployed)`)
  .addFlag('dryRun', 'Print planned changes without sending')
  .setAction(async ({action, role, account, on, instance, dryRun}: RolesArgs, hre) => {
    const {ethers, deployments} = hre
    const {rawTx, get, catchUnknownSigner} = deployments

    if (!['grant', 'revoke', 'renounce'].includes(action)) {
      throw new Error(`--action must be grant | revoke | renounce (got '${action}')`)
    }
    const accounts = account.split(',').map((a) => ethers.utils.getAddress(a.trim()))

    // Resolve each requested role → {name, isRaw, contract}. Named roles infer their contract.
    const resolveRole = (r: string) => {
      const isRaw = r.startsWith('0x')
      if ((!isRaw && r === 'DEFAULT_ADMIN_ROLE') || (isRaw && r.toLowerCase() === ZERO32)) {
        throw new Error('DEFAULT_ADMIN_ROLE is not managed here — use the `handoff` task (2-step + delay transfer).')
      }
      let contractKind = on as ContractKind | undefined
      if (!contractKind) {
        if (isRaw) throw new Error('Pass --on Treasury|YieldDistributor when using a raw 0x role id.')
        contractKind = ROLE_CONTRACT[r]
        if (!contractKind) {
          throw new Error(
            `Unknown role '${r}'. Known: ${Object.keys(ROLE_CONTRACT).join(', ')} — or pass --on with a raw 0x id.`,
          )
        }
      }
      return {name: r, isRaw, contractKind}
    }
    const roles = role
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean)
      .map(resolveRole)

    const method = action === 'grant' ? 'grantRole' : action === 'revoke' ? 'revokeRole' : 'renounceRole'
    const argName = method === 'renounceRole' ? 'callerConfirmation' : 'account'
    const inputsSpec = [
      {name: 'role', type: 'bytes32'},
      {name: argName, type: 'address'},
    ]
    const instances = resolveInstances(hre, instance)

    console.log(
      `\nroles: ${action} [${roles.map((r) => r.name).join(', ')}]${dryRun ? ' (dry-run)' : ''}  [${hre.network.name}]`,
    )
    console.log(`  Accounts: ${accounts.join(', ')}`)
    console.log(`  Instances: ${instances.join(', ') || '(none deployed)'}\n`)

    // Calls whose signer (the DEFAULT_ADMIN) isn't available here get collected into a Safe batch.
    const batch: TxBuilderTransaction[] = []
    let safeAddr = ''

    for (const inst of instances) {
      const base = INSTANCES[inst]
      console.log(`── ${inst} (${base}) ──`)
      for (const {name, isRaw, contractKind} of roles) {
        const alias = contractKind === 'Treasury' ? `${base}Treasury` : `${base}YieldDistributor`
        const {abi, address: artifactAddr} = await get(alias)
        // The token's own Treasury, not the artifact: while a migration is pending the artifact is the new, empty one
        const addr = contractKind === 'Treasury' ? await readAs<string>(hre, base, 'treasury') : artifactAddr
        const target = new ethers.Contract(addr, abi, ethers.provider)
        const roleId = isRaw ? name : await callAs<string>(target, name) // role-constant getter → bytes32

        for (const acct of accounts) {
          const has = await callAs<boolean>(target, 'hasRole', roleId, acct)
          if (action === 'grant' && has) {
            console.log(`  ✓ ${name} → ${acct} already held — skip`)
            continue
          }
          if (action !== 'grant' && !has) {
            console.log(`  – ${name} → ${acct} not held — skip`)
            continue
          }
          // grant/revoke are sent by the admin; renounce must be sent by the account itself.
          const from = action === 'renounce' ? acct : await callAs<string>(target, 'defaultAdmin')
          if (dryRun) {
            console.log(`  ⇢ WOULD ${action} ${name} → ${acct} (from ${from})`)
            continue
          }
          const data = target.interface.encodeFunctionData(method, [roleId, acct])
          const unknown = await catchUnknownSigner(() => rawTx({from, to: addr, data, log: true}), {log: true})
          if (unknown) {
            // Signer (Safe) not available locally → queue a decodable Safe TB entry.
            safeAddr = from
            batch.push({
              to: addr,
              value: '0',
              data: null,
              contractMethod: {inputs: inputsSpec, name: method, payable: false},
              contractInputsValues: {role: roleId, [argName]: acct},
            })
            console.log(`  ⧗ ${name} → ${acct}: queued for Safe batch (admin ${from} not signable here)`)
          } else {
            console.log(`  ✓ ${action}d ${name} → ${acct}`)
          }
        }
      }
      console.log('')
    }

    if (batch.length > 0) {
      const chainId = hre.network.config.chainId ?? Number(await hre.getChainId())
      const out = `./handoff/${hre.network.name}-roles-${action}.json`
      fs.mkdirSync('./handoff', {recursive: true})
      fs.writeFileSync(
        out,
        JSON.stringify(
          {
            version: '1.0',
            chainId: String(chainId),
            createdAt: Date.now(),
            meta: {
              name: `roles ${action}`,
              description: `${method}() — ${batch.length} call(s) requiring the DEFAULT_ADMIN (${safeAddr}).`,
              txBuilderVersion: '1.16.5',
              createdFromSafeAddress: safeAddr,
              createdFromOwnerAddress: '',
            },
            transactions: batch,
          },
          null,
          2,
        ),
      )
      console.log(`→ ${batch.length} call(s) need the Safe (current admin ${safeAddr}). Batch written: ${out}`)
      console.log(`  Import into the Safe Transaction Builder, sign & execute.`)
    }
  })
