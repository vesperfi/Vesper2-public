import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {ContractAliases} from '../../../helpers'
import {deploySanctionsList} from '../../../helpers/sanctions-list'

const {VesperUSD, VesperUSDTreasury, VesperUSDGateway, SVesperUSD, VesperUSDSanctionsList} = ContractAliases

/**
 * Deploy SanctionsList for USDv (USDv blacklist + RedStone sanctions oracle) and set it on the USDv Treasury
 *
 * The Gateway and StakingVault check sanctions only through the Treasury's list, so the setter is queued in the same
 * Safe batch as their upgrade. A later list version is a new deployment plus this one setter.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  await deploySanctionsList(hre, {
    listAlias: VesperUSDSanctionsList,
    peggedTokenAlias: VesperUSD,
    treasuryAlias: VesperUSDTreasury,
  })
}

func.tags = [VesperUSDSanctionsList]
func.dependencies = [VesperUSD, VesperUSDTreasury, VesperUSDGateway, SVesperUSD, 'SetupConnections']

export default func
