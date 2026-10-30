import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {updateParamIfNeeded, ContractAliases} from '../../../helpers'
import {isTreasuryMigrationPending} from '../../../helpers/treasury-migration'

const {VesperBTC, VesperBTCTreasury, VesperBTCGateway, SVesperBTC, VesperBTCYieldDistributor} = ContractAliases

/**
 * Wire up VesperBTC contract connections:
 * 1. VesperBTC.updateTreasury(VesperBTCTreasury)
 * 2. VesperBTC.updateGateway(VesperBTCGateway)
 * 3. SVesperBTC.updateYieldDistributor(VesperBTCYieldDistributor)
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {deployments} = hre
  const {get} = deployments

  const {address: treasuryAddress} = await get(VesperBTCTreasury)
  const {address: gatewayAddress} = await get(VesperBTCGateway)
  const {address: yieldDistributorAddress} = await get(VesperBTCYieldDistributor)

  // A pending migration owns this call: on its own it would point the token at a Treasury with no collateral yet
  if (await isTreasuryMigrationPending(hre, {peggedTokenAlias: VesperBTC, treasuryAlias: VesperBTCTreasury})) {
    console.log(
      `VesperBTCTreasury migration to ${treasuryAddress} is pending: leaving updateTreasury to MigrateVesperBTCTreasury`,
    )
  } else {
    await updateParamIfNeeded(hre, {
      contractAlias: VesperBTC,
      readMethod: 'treasury',
      writeMethod: 'updateTreasury',
      writeArgs: [treasuryAddress],
    })
  }

  await updateParamIfNeeded(hre, {
    contractAlias: VesperBTC,
    readMethod: 'gateway',
    writeMethod: 'updateGateway',
    writeArgs: [gatewayAddress],
  })

  await updateParamIfNeeded(hre, {
    contractAlias: SVesperBTC,
    readMethod: 'yieldDistributor',
    writeMethod: 'updateYieldDistributor',
    writeArgs: [yieldDistributorAddress],
  })
}

func.tags = ['VesperBTCSetupConnections']
func.dependencies = [VesperBTC, VesperBTCTreasury, VesperBTCGateway, SVesperBTC, VesperBTCYieldDistributor]

export default func
