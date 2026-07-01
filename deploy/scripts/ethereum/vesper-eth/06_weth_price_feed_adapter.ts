import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployNonUpgradeable, ContractAliases, NonUpgradableContracts} from '../../../helpers'
import {WethPriceFeedConfig} from '../../../config'

const {WethPriceFeedAdapter} = ContractAliases

/**
 * Deploy the WETH price feed adapter — FixedPriceFeedAdapter hardcoded to 1.0.
 *
 * WETH is 1:1 redeemable for ETH, so its price in ETH is hardcoded to 1.0.
 * Constructor (FixedPriceFeedAdapter): (int256 price, uint8 decimals, string description)
 *   price = 1e8, decimals = 8  =>  latestPrice == unitPrice == 1e8  =>  par valuation.
 *
 * The whitelist step (`VesperETHWhitelistTokens`) reads this deployment's address
 * as the WETH oracle.
 *
 * NOTE: Valid only while WETH is the sole collateral. An LST (wstETH/weETH) is NOT
 * 1:1 with ETH and must be priced with a real rate adapter, not this fixed 1.0.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  await deployNonUpgradeable(hre, NonUpgradableContracts.WethPriceFeedAdapter, [
    WethPriceFeedConfig.price, // price_: 1.0 at 8 decimals
    WethPriceFeedConfig.decimals, // decimals_
    WethPriceFeedConfig.description, // description_
  ])
}

func.tags = [WethPriceFeedAdapter]

export default func
