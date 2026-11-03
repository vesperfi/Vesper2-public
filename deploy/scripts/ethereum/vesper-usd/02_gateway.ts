import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployUpgradable, UpgradableContracts, ContractAliases} from '../../../helpers'
import {isTreasuryMigrated} from '../../../helpers/treasury-migration'
import {VesperUSDGatewayConfig} from '../../../config'

const {VesperUSD, VesperUSDGateway} = ContractAliases

/**
 * Deploy Gateway (UPGRADEABLE)
 *
 * This is an UPGRADEABLE contract via OpenZeppelin v5 TransparentProxy pattern.
 * Uses the default OZ v5 ProxyAdmin (auto-created by the proxy, owned by GOVERNOR).
 *
 * Initialize args:
 * - peggedToken_: Address of the PeggedToken (USDv) contract
 * - mintLimit_: Maximum total mint limit (e.g., 100M USDv)
 * - initialWithdrawalDelay_: Withdrawal delay period (e.g., 7 days = 604800 seconds)
 *
 * The Gateway:
 * - Handles minting and redeeming of PeggedToken
 * - Uses Treasury for role management (reads roles from Treasury)
 * - Has withdrawal delay mechanism for security
 * - Supports AMO (Algorithmic Market Operations) minting
 *
 * After deployment:
 * 1. Call PeggedToken.updateGateway(gateway) - IMPORTANT: Must be done after Treasury is set
 * 2. Configure instant redeem whitelist if needed
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {deployments} = hre
  const {get} = deployments

  // Get the deployed PeggedToken address
  const {address: vesperUSDAddress} = await get(VesperUSD)

  // The Gateway prices through the Treasury's peg band, which a Treasury from before the migration does not have
  if (!(await isTreasuryMigrated(hre, VesperUSD))) {
    console.log(
      `${VesperUSDGateway}: the live Treasury predates the migration, leaving the Gateway upgrade until it has run`,
    )
    return
  }

  await deployUpgradable({
    hre,
    contractConfig: UpgradableContracts.VesperUSDGateway,
    initializeArgs: [
      vesperUSDAddress, // peggedToken_
      VesperUSDGatewayConfig.mintLimit, // mintLimit_
      VesperUSDGatewayConfig.withdrawalDelay, // initialWithdrawalDelay_
    ],
  })
}

func.tags = [VesperUSDGateway]
func.dependencies = [VesperUSD]

export default func
