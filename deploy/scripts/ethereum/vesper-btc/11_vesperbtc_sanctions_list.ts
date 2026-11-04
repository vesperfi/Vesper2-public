import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {ContractAliases} from '../../../helpers'
import {deploySanctionsList} from '../../../helpers/sanctions-list'

const {VesperBTC, VesperBTCTreasury, VesperBTCGateway, SVesperBTC, VesperBTCSanctionsList} = ContractAliases

/**
 * Deploy SanctionsList for BTCv (BTCv blacklist + RedStone sanctions oracle) and set it on the BTCv Treasury
 *
 * The Gateway and StakingVault check sanctions only through the Treasury's list, so the setter is queued in the same
 * Safe batch as their upgrade. A later list version is a new deployment plus this one setter.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  await deploySanctionsList(hre, {
    listAlias: VesperBTCSanctionsList,
    peggedTokenAlias: VesperBTC,
    treasuryAlias: VesperBTCTreasury,
  })
}

func.tags = [VesperBTCSanctionsList]
func.dependencies = [VesperBTC, VesperBTCTreasury, VesperBTCGateway, SVesperBTC, 'VesperBTCSetupConnections']

export default func
