import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployNonUpgradeable, grantRoleIfNeeded, ContractAliases, NonUpgradableContracts} from '../../../helpers'
import {isTreasuryMigrationPending} from '../../../helpers/treasury-migration'
import {readAs} from '../../../helpers/typed'

const {VesperUSD, VesperUSDTreasury, VesperUSDYieldDistributor, VesperUSDYieldManager} = ContractAliases

/**
 * Deploy YieldManager for USDv: non-upgradeable keeper periphery
 *
 * Besides deploying, this queues the two grants that activate it (idempotent; Safe batch on
 * production): UMM_ROLE on the Treasury and DISTRIBUTOR_ROLE on the YieldDistributor.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  // UMM_ROLE goes on the Treasury artifact, which during a pending migration is not the one the token uses yet
  if (await isTreasuryMigrationPending(hre, {peggedTokenAlias: VesperUSD, treasuryAlias: VesperUSDTreasury})) {
    console.log(
      'Skipping VesperUSDYieldManager: a VesperUSDTreasury migration is pending, run it after the Safe executes',
    )
    return
  }

  const {deployments} = hre
  const {get} = deployments

  const {address: peggedTokenAddress} = await get(VesperUSD)
  const {address: yieldDistributorAddress} = await get(VesperUSDYieldDistributor)

  const {address: yieldManagerAddress} = await deployNonUpgradeable(hre, NonUpgradableContracts.VesperUSDYieldManager, [
    peggedTokenAddress,
    yieldDistributorAddress,
  ])

  const ummRole = await readAs<string>(hre, VesperUSDTreasury, 'UMM_ROLE')
  await grantRoleIfNeeded(hre, VesperUSDTreasury, ummRole, yieldManagerAddress)

  const distributorRole = await readAs<string>(hre, VesperUSDYieldDistributor, 'DISTRIBUTOR_ROLE')
  await grantRoleIfNeeded(hre, VesperUSDYieldDistributor, distributorRole, yieldManagerAddress)
}

// No `dependencies`: this is an incremental script; running dependency scripts would redeploy
// drifted contracts. `get()` reads the existing artifacts instead.
func.tags = [VesperUSDYieldManager]

export default func
