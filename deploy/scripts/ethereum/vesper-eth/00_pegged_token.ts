import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployNonUpgradeable, ContractAliases, NonUpgradableContracts} from '../../../helpers'
import {VesperETHConfig} from '../../../config'
import Address from '../../../helpers/address'

const {VesperETH} = ContractAliases

/**
 * Deploy PeggedToken (ETHv)
 *
 * This is a NON-UPGRADEABLE contract that serves as the pegged token (1:1 ETH).
 *
 * Constructor args:
 * - name_: "Vesper ETH"
 * - symbol_: "ETHv"
 * - owner_: GOVERNOR (multisig) or deployer on local networks
 *
 * After deployment, need to:
 * 1. Deploy Treasury
 * 2. Call PeggedToken.updateTreasury(treasury)
 * 3. Deploy Gateway
 * 4. Call PeggedToken.updateGateway(gateway)
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {getNamedAccounts} = hre
  const {deployer} = await getNamedAccounts()

  // Use deployer as owner on local networks, GOVERNOR on production
  const owner = ['hardhat', 'localhost'].includes(hre.network.name) ? deployer : Address.GOVERNOR || deployer

  await deployNonUpgradeable(hre, NonUpgradableContracts.VesperETH, [
    VesperETHConfig.name, // name
    VesperETHConfig.symbol, // symbol
    owner, // owner
  ])
}

func.tags = [VesperETH]

export default func
