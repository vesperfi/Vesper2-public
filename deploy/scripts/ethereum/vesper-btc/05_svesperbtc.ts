import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployUpgradable, UpgradableContracts, ContractAliases} from '../../../helpers'
import {isTreasuryMigrated} from '../../../helpers/treasury-migration'
import {SVesperBTCConfig} from '../../../config'
import Address from '../../../helpers/address'

const {VesperBTC, SVesperBTC} = ContractAliases

/**
 * Deploy StakingVault as sVesperBTC — UPGRADEABLE
 *
 * Initialize args:
 * - asset_:   VesperBTC token address
 * - name_:    "Staked Vesper BTC"
 * - symbol_:  "sVesperBTC"
 * - owner_:   GOVERNOR (multisig) or deployer on local networks
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {deployments, getNamedAccounts} = hre
  const {get} = deployments
  const {deployer} = await getNamedAccounts()

  const {address: VesperBTCAddress} = await get(VesperBTC)
  const owner = ['hardhat', 'localhost'].includes(hre.network.name) ? deployer : Address.GOVERNOR || deployer

  // The StakingVault checks sanctions through the Treasury, which a Treasury from before the migration cannot do
  if (!(await isTreasuryMigrated(hre, VesperBTC))) {
    console.log(`${SVesperBTC}: the live Treasury predates the migration, leaving the upgrade until it has run`)
    return
  }

  await deployUpgradable({
    hre,
    contractConfig: UpgradableContracts.SVesperBTC,
    initializeArgs: [VesperBTCAddress, SVesperBTCConfig.name, SVesperBTCConfig.symbol, owner],
  })
}

func.tags = [SVesperBTC]
func.dependencies = [VesperBTC]

export default func
