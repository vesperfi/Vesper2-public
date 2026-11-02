import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployUpgradable, ContractAliases, UpgradableContracts} from '../../../helpers'
import Address from '../../../helpers/address'

const {VesperBTC, VesperBTCTreasury} = ContractAliases

/**
 * Deploy Treasury for VesperBTC (UPGRADEABLE)
 *
 * Initialize args:
 * - peggedToken_: VesperBTC token address
 * - admin_:       GOVERNOR (multisig) or deployer on local networks
 *
 * An existing Treasury that is not behind a proxy is kept: 10_vesperbtc_migrate_treasury.ts replaces it, moving the
 * collateral in the same Safe batch as updateTreasury.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {deployments, getNamedAccounts} = hre
  const {get, getOrNull} = deployments
  const {deployer} = await getNamedAccounts()

  const existing = await getOrNull(VesperBTCTreasury)
  if (existing && !(await getOrNull(`${VesperBTCTreasury}_Proxy`))) {
    console.log(
      `Keeping ${VesperBTCTreasury} at ${existing.address}: not behind a proxy, replace it through a migration`,
    )
    return
  }

  const {address: VesperBTCAddress} = await get(VesperBTC)
  const admin = ['hardhat', 'localhost'].includes(hre.network.name) ? deployer : Address.GOVERNOR || deployer

  await deployUpgradable({
    hre,
    contractConfig: UpgradableContracts.VesperBTCTreasury,
    initializeArgs: [VesperBTCAddress, admin],
  })
}

func.tags = [VesperBTCTreasury]
func.dependencies = [VesperBTC]

export default func
