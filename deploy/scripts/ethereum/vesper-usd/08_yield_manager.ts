import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployNonUpgradeable, grantRoleIfNeeded, ContractAliases, NonUpgradableContracts} from '../../../helpers'

const {VesperUSD, VesperUSDTreasury, VesperUSDYieldDistributor, VesperUSDYieldManager} = ContractAliases

/**
 * Deploy YieldManager for USDv: non-upgradeable keeper periphery
 *
 * Besides deploying, this queues the two grants that activate it (idempotent; Safe batch on
 * production): UMM_ROLE on the Treasury and DISTRIBUTOR_ROLE on the YieldDistributor.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {deployments} = hre
  const {get, read} = deployments

  const {address: peggedTokenAddress} = await get(VesperUSD)
  const {address: yieldDistributorAddress} = await get(VesperUSDYieldDistributor)

  const {address: yieldManagerAddress} = await deployNonUpgradeable(hre, NonUpgradableContracts.VesperUSDYieldManager, [
    peggedTokenAddress,
    yieldDistributorAddress,
  ])

  const ummRole = await read(VesperUSDTreasury, 'UMM_ROLE')
  await grantRoleIfNeeded(hre, VesperUSDTreasury, ummRole, yieldManagerAddress)

  const distributorRole = await read(VesperUSDYieldDistributor, 'DISTRIBUTOR_ROLE')
  await grantRoleIfNeeded(hre, VesperUSDYieldDistributor, distributorRole, yieldManagerAddress)
}

func.tags = [VesperUSDYieldManager]
func.dependencies = [VesperUSD, VesperUSDTreasury, VesperUSDYieldDistributor]

export default func
