import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {updateParamIfNeeded, ContractAliases} from '../../../helpers'
import {isTreasuryMigrationPending} from '../../../helpers/treasury-migration'

const {VesperUSD, VesperUSDTreasury, VesperUSDGateway, SVesperUSD, VesperUSDYieldDistributor} = ContractAliases

/**
 * Setup contract connections and cross-references
 *
 * This script connects all deployed contracts together:
 * 1. PeggedToken.updateTreasury(treasury) - Required before setting gateway
 * 2. PeggedToken.updateGateway(gateway) - Allows Gateway to mint/burn
 * 3. StakingVault.updateYieldDistributor(yieldDistributor) - Enables yield drip
 *
 * Note: These updates require owner/admin permissions.
 * On production networks, they will be batched for multisig execution.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {deployments} = hre
  const {get} = deployments

  // Get all deployed contract addresses
  const {address: treasuryAddress} = await get(VesperUSDTreasury)
  const {address: gatewayAddress} = await get(VesperUSDGateway)
  const {address: yieldDistributorAddress} = await get(VesperUSDYieldDistributor)

  // 1. Set Treasury on PeggedToken (must be done before setting Gateway). A pending migration owns this call: on its
  // own it would point the token at a Treasury that holds no collateral yet
  if (await isTreasuryMigrationPending(hre, {peggedTokenAlias: VesperUSD, treasuryAlias: VesperUSDTreasury})) {
    console.log(
      `VesperUSDTreasury migration to ${treasuryAddress} is pending: leaving updateTreasury to MigrateVesperUSDTreasury`,
    )
  } else {
    await updateParamIfNeeded(hre, {
      contractAlias: VesperUSD,
      readMethod: 'treasury',
      writeMethod: 'updateTreasury',
      writeArgs: [treasuryAddress],
    })
  }

  // 2. Set Gateway on PeggedToken (requires Treasury to be set first)
  await updateParamIfNeeded(hre, {
    contractAlias: VesperUSD,
    readMethod: 'gateway',
    writeMethod: 'updateGateway',
    writeArgs: [gatewayAddress],
  })

  // 3. Set YieldDistributor on StakingVault
  await updateParamIfNeeded(hre, {
    contractAlias: SVesperUSD,
    readMethod: 'yieldDistributor',
    writeMethod: 'updateYieldDistributor',
    writeArgs: [yieldDistributorAddress],
  })
}

func.tags = ['SetupConnections']
func.dependencies = [VesperUSD, VesperUSDTreasury, VesperUSDGateway, SVesperUSD, VesperUSDYieldDistributor]

export default func
