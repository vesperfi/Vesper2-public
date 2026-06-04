import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployNonUpgradeable, ContractAliases, NonUpgradableContracts} from '../../../helpers'
import Address from '../../../helpers/address'

const {VesperBTC, VesperBTCTreasury} = ContractAliases

/**
 * Deploy Treasury for VesperBTC
 *
 * Constructor args:
 * - peggedToken_: VesperBTC token address
 * - admin_:       GOVERNOR (multisig) or deployer on local networks
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {deployments, getNamedAccounts} = hre
  const {get} = deployments
  const {deployer} = await getNamedAccounts()

  const {address: VesperBTCAddress} = await get(VesperBTC)
  const admin = ['hardhat', 'localhost'].includes(hre.network.name) ? deployer : Address.GOVERNOR || deployer

  await deployNonUpgradeable(hre, NonUpgradableContracts.VesperBTCTreasury, [VesperBTCAddress, admin])
}

func.tags = [VesperBTCTreasury]
func.dependencies = [VesperBTC]

export default func
