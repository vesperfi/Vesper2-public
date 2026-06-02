import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployNonUpgradeable, ContractAliases, NonUpgradableContracts} from '../../../helpers'
import {UsdcPriceFeedConfig} from '../../../config'

const {UsdcPriceFeedAdapter} = ContractAliases

/**
 * Deploy the USDC price feed adapter — FixedPriceFeedAdapter hardcoded to 1.0.
 *
 * Constructor (FixedPriceFeedAdapter): (int256 price, uint8 decimals, string description)
 *   price = 1e8, decimals = 8  =>  latestPrice == unitPrice == 1e8  =>  par valuation.
 *
 * The whitelist step (`WhitelistTokens`) reads this deployment's address as the USDC oracle.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  await deployNonUpgradeable(hre, NonUpgradableContracts.UsdcPriceFeedAdapter, [
    UsdcPriceFeedConfig.price,
    UsdcPriceFeedConfig.decimals,
    UsdcPriceFeedConfig.description,
  ])
}

func.tags = [UsdcPriceFeedAdapter]

export default func
