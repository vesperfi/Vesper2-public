import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployUpgradable, UpgradableContracts, ContractAliases} from '../../../helpers'
import {isTreasuryMigrated} from '../../../helpers/treasury-migration'
import {VesperETHGatewayConfig} from '../../../config'

const {VesperETH, VesperETHGateway} = ContractAliases

/**
 * Deploy Gateway for VesperETH — UPGRADEABLE
 *
 * This is an UPGRADEABLE contract via OpenZeppelin v5 TransparentProxy pattern.
 * Uses the default OZ v5 ProxyAdmin (auto-created by the proxy, owned by GOVERNOR).
 *
 * Initialize args:
 * - peggedToken_: Address of the PeggedToken (ETHv) contract
 * - mintLimit_: Maximum total mint limit (e.g., 30,000 ETHv)
 * - initialWithdrawalDelay_: Withdrawal delay period in seconds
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
  const {address: vesperETHAddress} = await get(VesperETH)

  // The Gateway prices through the Treasury's peg band, which a Treasury from before the migration does not have
  if (!(await isTreasuryMigrated(hre, VesperETH))) {
    console.log(
      `${VesperETHGateway}: the live Treasury predates the migration, leaving the Gateway upgrade until it has run`,
    )
    return
  }

  await deployUpgradable({
    hre,
    contractConfig: UpgradableContracts.VesperETHGateway,
    initializeArgs: [
      vesperETHAddress, // peggedToken_
      VesperETHGatewayConfig.mintLimit, // mintLimit_
      VesperETHGatewayConfig.withdrawalDelay, // initialWithdrawalDelay_
    ],
  })
}

func.tags = [VesperETHGateway]
func.dependencies = [VesperETH]

export default func
