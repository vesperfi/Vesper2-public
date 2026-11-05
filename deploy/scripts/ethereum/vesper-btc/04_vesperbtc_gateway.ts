import {UpgradableContracts, ContractAliases} from '../../../helpers'
import {GatewaySetup, gatewayDeployScript} from '../../../helpers/gateway'
import {VesperBTCGatewayConfig} from '../../../config'

const {VesperBTC, VesperBTCGateway} = ContractAliases

/**
 * Deploy Gateway for VesperBTC — UPGRADEABLE
 *
 * Initialize args:
 * - asset_:           VesperBTC token address
 * - mintLimit_:       maximum total mint cap
 * - withdrawalDelay_: withdrawal delay in seconds
 *
 * The upgrade of a live Gateway rides in the Treasury migration batch, see deploy/helpers/gateway.ts.
 */
export const gatewaySetup: GatewaySetup = {
  peggedTokenAlias: VesperBTC,
  contractConfig: UpgradableContracts.VesperBTCGateway,
  config: VesperBTCGatewayConfig,
}

const func = gatewayDeployScript(gatewaySetup)

func.tags = [VesperBTCGateway]
func.dependencies = [VesperBTC]

export default func
