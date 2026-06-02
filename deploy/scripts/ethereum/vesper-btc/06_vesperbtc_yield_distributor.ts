import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployUpgradable, UpgradableContracts, ContractAliases} from '../../../helpers'
import Address from '../../../helpers/address'

const {VesperBTC, SVesperBTC, VesperBTCYieldDistributor} = ContractAliases

/**
 * Deploy YieldDistributor for sVesperBTC — UPGRADEABLE
 *
 * Initialize args:
 * - asset_:  VesperBTC token address (the token being distributed as yield)
 * - vault_:  sVesperBTC staking vault address (recipient of dripped yield)
 * - admin_:  GOVERNOR (multisig) or deployer on local networks
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {deployments, getNamedAccounts} = hre
  const {get} = deployments
  const {deployer} = await getNamedAccounts()

  const {address: VesperBTCAddress} = await get(VesperBTC)
  const {address: sVesperBTCAddress} = await get(SVesperBTC)
  const admin = ['hardhat', 'localhost'].includes(hre.network.name) ? deployer : Address.GOVERNOR || deployer

  await deployUpgradable({
    hre,
    contractConfig: UpgradableContracts.VesperBTCYieldDistributor,
    initializeArgs: [VesperBTCAddress, sVesperBTCAddress, admin],
  })
}

func.tags = [VesperBTCYieldDistributor]
func.dependencies = [VesperBTC, SVesperBTC]

export default func
