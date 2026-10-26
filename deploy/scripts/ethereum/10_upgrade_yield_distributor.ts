import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployUpgradable, UpgradableContracts} from '../../helpers'

const {VesperUSDYieldDistributor, VesperETHYieldDistributor} = UpgradableContracts

const yieldDistributors = [VesperUSDYieldDistributor, VesperETHYieldDistributor]

/**
 * Upgrade the USDv and ETHv YieldDistributor proxies, and nothing else
 *
 * Both proxies share one `YieldDistributor_Implementation`: it is deployed once and an
 * `upgradeAndCall` is queued per proxy, so the Safe batch holds exactly two calls.
 *
 * Run with the batch script so the upgrades are proposed (or executed by the impersonated Safe on a fork):
 *   npx hardhat deploy --network <network> --tags UpgradeYieldDistributor,MultisigTxs
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  for (const contractConfig of yieldDistributors) {
    // The proxies exist (see `skip`), so `deployUpgradable` only upgrades and never reads the initialize args
    await deployUpgradable({hre, contractConfig, initializeArgs: []})
  }
}

// Upgrade only: on a fresh deployment the proxies are created by the `04_yield_distributor` scripts
func.skip = async ({deployments: {getOrNull}}: HardhatRuntimeEnvironment) => {
  for (const {alias} of yieldDistributors) {
    if (!(await getOrNull(`${alias}_Proxy`))) return true
  }
  return false
}

// No `dependencies`: running the YieldDistributor scripts' dependencies would deploy and queue a StakingVault
// upgrade too.
func.tags = ['UpgradeYieldDistributor']

export default func
