import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {ContractAliases} from '../../../helpers'
import {deploySanctionsList} from '../../../helpers/sanctions-list'

const {VesperETH, VesperETHTreasury, VesperETHGateway, SVesperETH, VesperETHSanctionsList} = ContractAliases

/**
 * Deploy SanctionsList for ETHv (ETHv blacklist + RedStone sanctions oracle) and set it on the ETHv Treasury
 *
 * The Gateway and StakingVault check sanctions only through the Treasury's list, so the setter is queued in the same
 * Safe batch as their upgrade. A later list version is a new deployment plus this one setter.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  await deploySanctionsList(hre, {
    listAlias: VesperETHSanctionsList,
    peggedTokenAlias: VesperETH,
    treasuryAlias: VesperETHTreasury,
  })
}

func.tags = [VesperETHSanctionsList]
func.dependencies = [VesperETH, VesperETHTreasury, VesperETHGateway, SVesperETH, 'VesperETHSetupConnections']

export default func
