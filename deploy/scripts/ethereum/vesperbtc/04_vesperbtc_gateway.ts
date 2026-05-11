import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployUpgradable, UpgradableContracts, ContractAliases} from '../../../helpers'
import {VesperBTCGatewayConfig} from '../../../config'

const {VesperBTC, VesperBTCGateway} = ContractAliases

/**
 * Deploy Gateway for VesperBTC — UPGRADEABLE
 *
 * Initialize args:
 * - asset_:           VesperBTC token address
 * - mintLimit_:       maximum total mint cap
 * - withdrawalDelay_: withdrawal delay in seconds
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {deployments} = hre
  const {get} = deployments

  const {address: VesperBTCAddress} = await get(VesperBTC)

  await deployUpgradable({
    hre,
    contractConfig: UpgradableContracts.VesperBTCGateway,
    initializeArgs: [VesperBTCAddress, VesperBTCGatewayConfig.mintLimit, VesperBTCGatewayConfig.withdrawalDelay],
  })
}

func.tags = [VesperBTCGateway]
func.dependencies = [VesperBTC]

export default func
