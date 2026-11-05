import {UpgradableContracts, ContractAliases} from '../../../helpers'
import {GatewaySetup, gatewayDeployScript} from '../../../helpers/gateway'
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
 *
 * The upgrade of a live Gateway rides in the Treasury migration batch, see deploy/helpers/gateway.ts.
 */
export const gatewaySetup: GatewaySetup = {
  peggedTokenAlias: VesperETH,
  contractConfig: UpgradableContracts.VesperETHGateway,
  config: VesperETHGatewayConfig,
}

const func = gatewayDeployScript(gatewaySetup)

func.tags = [VesperETHGateway]
func.dependencies = [VesperETH]

export default func
