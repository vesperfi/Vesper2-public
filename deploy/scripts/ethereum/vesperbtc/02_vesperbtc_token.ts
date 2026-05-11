import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployNonUpgradeable, ContractAliases} from '../../../helpers'
import {VesperBTCConfig} from '../../../config'
import Address from '../../../helpers/address'

const {VesperBTC} = ContractAliases

/**
 * Deploy PeggedToken as VesperBTC
 *
 * Constructor args:
 * - name_:   "Vesper BTC"
 * - symbol_: "VesperBTC"
 * - owner_:  GOVERNOR (multisig) or deployer on local networks
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {getNamedAccounts} = hre
  const {deployer} = await getNamedAccounts()

  const owner = ['hardhat', 'localhost'].includes(hre.network.name) ? deployer : Address.GOVERNOR || deployer

  await deployNonUpgradeable(
    hre,
    VesperBTC,
    [VesperBTCConfig.name, VesperBTCConfig.symbol, owner],
    'PeggedToken' // artifact name
  )
}

func.tags = [VesperBTC]

export default func
