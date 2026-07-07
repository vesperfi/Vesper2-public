import {task} from 'hardhat/config'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import fs from 'fs'

/**
 * Manage operational roles on one or more instances (grant / revoke / renounce).
 *
 * Standalone task — never runs during `hardhat deploy`. Idempotent, discovery-driven, --dry-run.
 * Signed by the current DEFAULT_ADMIN (the deployer EOA while the handoff is only initiated; the
 * Safe once it has accepted — in which case grant/revoke auto-defer to a Safe batch).
 *
 * Roles by contract (name → contract inferred automatically):
 *   Treasury:          KEEPER_ROLE, MAINTAINER_ROLE, UMM_ROLE
 *   YieldDistributor:  DISTRIBUTOR_ROLE
 * DEFAULT_ADMIN_ROLE is refused here — it's the AccessControlDefaultAdminRules two-step; use the `handoff` task.
 *
 * Examples:
 *   npx hardhat roles --role KEEPER_ROLE --account 0xabc,0xdef --instance all --dry-run --network ethereum
 *   npx hardhat roles --action revoke --role MAINTAINER_ROLE --account 0x26D4… --instance vesper-usd --network ethereum
 *   npx hardhat roles --action renounce --role KEEPER_ROLE --account 0x26D4… --instance all --network ethereum
 *   npx hardhat roles --role 0x1234…  --on Treasury --account 0xabc --network ethereum   # raw bytes32 role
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

task('roles', 'Grant / revoke / renounce a role on Treasury or YieldDistributor across instances')
  .addOptionalParam('action', 'grant | revoke | renounce (default: grant)', 'grant')
  .addParam('role', 'Role name (KEEPER_ROLE, MAINTAINER_ROLE, UMM_ROLE, DISTRIBUTOR_ROLE) or a raw 0x<bytes32>')
  .addParam('account', 'Comma-separated address(es)')
  .addOptionalParam('on', 'Treasury | YieldDistributor (only needed for a raw 0x role id)')
  .addOptionalParam('instance', `${Object.keys(INSTANCES).join(' | ')} | all (default: all deployed)`)
  .addFlag('dryRun', 'Print planned changes without sending')
  .setAction(async ({action, role, account, on, instance, dryRun}, hre) => {
    const {ethers, deployments} = hre
    const {read, execute, catchUnknownSigner} = deployments

    if (!['grant', 'revoke', 'renounce'].includes(action)) {
      throw new Error(`--action must be grant | revoke | renounce (got '${action}')`)
    }
    const accounts = account.split(',').map((a: string) => ethers.utils.getAddress(a.trim()))

    // Resolve the target contract for this role.
    const isRaw = role.startsWith('0x')
    if ((!isRaw && role === 'DEFAULT_ADMIN_ROLE') || (isRaw && role.toLowerCase() === ZERO32)) {
      throw new Error(
        'DEFAULT_ADMIN_ROLE is not managed here — use the `handoff` task (it is a 2-step + delay transfer).'
      )
    }
    let contractKind = on as ContractKind | undefined
    if (!contractKind) {
      if (isRaw) throw new Error('Pass --on Treasury|YieldDistributor when using a raw 0x role id.')
      contractKind = ROLE_CONTRACT[role]
      if (!contractKind) {
        throw new Error(
          `Unknown role '${role}'. Known: ${Object.keys(ROLE_CONTRACT).join(', ')} — or pass --on with a raw 0x id.`
        )
      }
    }

    const method = action === 'grant' ? 'grantRole' : action === 'revoke' ? 'revokeRole' : 'renounceRole'
    const instances = resolveInstances(hre, instance)

    console.log(`\nroles: ${action} ${role} on ${contractKind}${dryRun ? ' (dry-run)' : ''}  [${hre.network.name}]`)
    console.log(`  Accounts: ${accounts.join(', ')}`)
    console.log(`  Instances: ${instances.join(', ') || '(none deployed)'}\n`)

    for (const inst of instances) {
      const base = INSTANCES[inst]
      const alias = contractKind === 'Treasury' ? `${base}Treasury` : `${base}YieldDistributor`
      const roleId = isRaw ? role : await read(alias, role) // role-constant getter → bytes32
      console.log(`── ${inst} (${base}) ──`)

      for (const acct of accounts) {
        const has = await read(alias, 'hasRole', roleId, acct)
        if (action === 'grant' && has) {
          console.log(`  ✓ ${acct} already has ${role} — skip`)
          continue
        }
        if (action !== 'grant' && !has) {
          console.log(`  – ${acct} does not have ${role} — skip`)
          continue
        }
        // grant/revoke are sent by the admin; renounce must be sent by the account itself.
        const from = action === 'renounce' ? acct : await read(alias, 'defaultAdmin')
        if (dryRun) {
          console.log(
            `  ⇢ WOULD ${action} ${role} ${
              action === 'revoke' ? 'from' : action === 'grant' ? 'to' : 'for'
            } ${acct} (from ${from})`
          )
          continue
        }
        const unknown = await catchUnknownSigner(() => execute(alias, {from, log: true}, method, roleId, acct), {
          log: true,
        })
        if (unknown) {
          console.log(`  ⚠ ${method} ${role} / ${acct}: not signable by ${from} here (deferred).`)
        } else {
          console.log(`  ✓ ${action}d ${role} — ${acct}`)
        }
      }
      console.log('')
    }
  })
