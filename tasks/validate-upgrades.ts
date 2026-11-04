import {task} from 'hardhat/config'
import chalk from 'chalk'
import {UpgradableContracts} from '../deploy/config'
import {deployedProxyAliases} from './helpers/instances'

task('validate-upgrades', "Check each proxy can be upgraded to this repo's implementation without breaking storage")
  .addOptionalParam('only', 'Comma separated proxy aliases to check (default: every deployed upgradeable contract)')
  .setAction(async ({only}: {only?: string}, hre) => {
    // Loaded here, not at config load: upgrades-core would otherwise slow down every hardhat command
    const {checkUpgradeSafety} = await import('@bloq/upgrade-safety')
    await hre.run('compile', {quiet: true})

    // Instances not yet deployed on this network (e.g. vesper-btc on ethereum) have no live layout to check against
    const aliases = only ? only.split(',') : await deployedProxyAliases(hre)
    let failed = 0
    for (const alias of aliases) {
      const config = UpgradableContracts[alias]
      if (!config) throw new Error(`Unknown upgradeable alias ${alias}`)
      const proxyDeployment = await hre.deployments.getOrNull(`${config.alias}_Proxy`)
      // Nothing live to break yet: the first deploy creates the proxy with this layout
      if (!proxyDeployment) {
        console.log(`${chalk.yellow('- skipped')}  ${alias} (no proxy deployed yet)`)
        continue
      }
      const proxy = proxyDeployment.address

      // An error on one proxy (e.g. live source not found) must not hide the result of the others
      try {
        const result = await checkUpgradeSafety(hre, proxy, config.contract, {kind: 'transparent'})
        const status = result.ok ? chalk.green('✓ safe') : chalk.red('✗ UNSAFE')
        console.log(`${status}  ${alias} (${proxy})`)
        console.log(`    live:    ${result.liveImplementation} = ${result.reference}`)
        console.log(`    upgrade: ${config.contract}`)
        for (const note of result.notes) console.log(`    note:    ${note}`)
        if (!result.ok) {
          failed++
          console.log(result.report.replace(/^/gm, '    '))
        }
      } catch (error) {
        failed++
        console.log(`${chalk.red('✗ ERROR')}  ${alias} (${proxy})`)
        console.log((error as Error).message.replace(/^/gm, '    '))
      }
    }

    if (failed) throw new Error(`${failed} of ${aliases.length} upgrades are unsafe or could not be checked`)
  })

module.exports = {}
