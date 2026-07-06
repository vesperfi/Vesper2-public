import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {updateParamIfNeeded, ContractAliases} from '../../../helpers'

const {VesperETH, VesperETHTreasury, VesperETHGateway, SVesperETH, VesperETHYieldDistributor} = ContractAliases

/**
 * Wire up VesperETH contract connections:
 * 1. VesperETH.updateTreasury(VesperETHTreasury) - Required before setting gateway
 * 2. VesperETH.updateGateway(VesperETHGateway) - Allows Gateway to mint/burn
 * 3. SVesperETH.updateYieldDistributor(VesperETHYieldDistributor) - Enables yield drip
 *
 * Note: These updates require owner/admin permissions.
 * On production networks, they will be batched for multisig execution.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {deployments} = hre
  const {get} = deployments

  // Get all deployed contract addresses
  const {address: treasuryAddress} = await get(VesperETHTreasury)
  const {address: gatewayAddress} = await get(VesperETHGateway)
  const {address: yieldDistributorAddress} = await get(VesperETHYieldDistributor)

  // 1. Set Treasury on PeggedToken (must be done before setting Gateway)
  await updateParamIfNeeded(hre, {
    contractAlias: VesperETH,
    readMethod: 'treasury',
    writeMethod: 'updateTreasury',
    writeArgs: [treasuryAddress],
  })

  // 2. Set Gateway on PeggedToken (requires Treasury to be set first)
  await updateParamIfNeeded(hre, {
    contractAlias: VesperETH,
    readMethod: 'gateway',
    writeMethod: 'updateGateway',
    writeArgs: [gatewayAddress],
  })

  // 3. Set YieldDistributor on StakingVault
  await updateParamIfNeeded(hre, {
    contractAlias: SVesperETH,
    readMethod: 'yieldDistributor',
    writeMethod: 'updateYieldDistributor',
    writeArgs: [yieldDistributorAddress],
  })
}

func.tags = ['VesperETHSetupConnections']
func.dependencies = [VesperETH, VesperETHTreasury, VesperETHGateway, SVesperETH, VesperETHYieldDistributor]

export default func
