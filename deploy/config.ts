import {parseEther} from 'ethers/lib/utils'

/**
 * Centralized deployment configuration
 * All deployment parameters should be defined here
 */

// =============================================================================
// NETWORK ADDRESSES
// =============================================================================

/**
 * Generic network addresses type - allows any string key for flexibility
 * Add new addresses as needed without modifying the interface
 */
type NetworkAddresses = Record<string, string>

export const NetworkAddresses: {[chainId: number]: NetworkAddresses} = {
  // Ethereum Mainnet
  1: {
    GOVERNOR: '0x9520b477Aa81180E6DdC006Fc09Fb6d3eb4e807A',
    GNOSIS_SAFE_ADDRESS: '0x9520b477Aa81180E6DdC006Fc09Fb6d3eb4e807A',

    // Chainlink feeds
    CHAINLINK_BTC_USD_FEED: '0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c',
    CHAINLINK_CBBTC_USD_FEED: '0x2665701293fCbEB223D11A08D826563EDcCE423A',

    // RedStone Sanctions Oracle (Chainalysis-compatible)
    REDSTONE_SANCTIONS_ORACLE: '0x574Ad490fE8087B580DB227a8Ca7EfB7C19Dc8C4',

    // Tokens
    WBTC: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
    CBBTC: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf',

    VESPER_VAULT_WBTC: '0x30c410D92e54B2b492D725D6CEBed98891817C91',
    VESPER_VAULT_CBBTC: '0xD954d72D885f8409bCBe3f15ad2fc3EcA4a5Ba33',
    VESPER_VAULT_HemiBTC: '0x54b8a87c9f85Dd2515CaAE1fad2dd85199900076',

    // VesperETH (ETHv) — WETH collateral, priced 1:1 with ETH via FixedPriceFeedAdapter
    WETH: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    VESPER_VAULT_WETH: '0x025a05f1967521806BB4c8a10Ba4b8c00A794F65', // Vesper Whitelisted Vault ETH (vwvETH)
  },

  // Hardhat local network - mirrors mainnet for fork testing
  31337: {
    GOVERNOR: '0x0000000000000000000000000000000000000000',
    GNOSIS_SAFE_ADDRESS: '0x0000000000000000000000000000000000000000',

    // Chainlink feeds
    CHAINLINK_BTC_USD_FEED: '0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c',
    CHAINLINK_CBBTC_USD_FEED: '0x0000000000000000000000000000000000000000',

    // RedStone Sanctions Oracle
    REDSTONE_SANCTIONS_ORACLE: '0x574Ad490fE8087B580DB227a8Ca7EfB7C19Dc8C4',

    // Tokens
    WBTC: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
    CBBTC: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf',

    // VesperBTC yield vaults
    VESPER_VAULT_WBTC: '0x30c410D92e54B2b492D725D6CEBed98891817C91',
    VESPER_VAULT_CBBTC: '0xD954d72D885f8409bCBe3f15ad2fc3EcA4a5Ba33',
    VESPER_VAULT_HemiBTC: '0x54b8a87c9f85Dd2515CaAE1fad2dd85199900076',

    // VesperETH (ETHv) — WETH collateral, priced 1:1 with ETH via FixedPriceFeedAdapter
    WETH: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    VESPER_VAULT_WETH: '0x025a05f1967521806BB4c8a10Ba4b8c00A794F65',
  },
}

// Resolve the address set for a chain (defaults to mainnet if not found).
export const getNetworkAddresses = (chainId: number): NetworkAddresses => {
  const addresses = NetworkAddresses[chainId]
  if (!addresses) {
    // Default to mainnet addresses if chain not found
    return NetworkAddresses[1]
  }
  return addresses
}

// =============================================================================
// VESPER USD (USDv) TOKEN CONFIGURATION
// =============================================================================

export const VesperUSDConfig = {
  name: 'Vesper USD',
  symbol: 'USDv',
}

// =============================================================================
// USDC PRICE FEED CONFIGURATION
// =============================================================================

// USDv launches with USDC as the only collateral and prices it with a hardcoded
// 1.0 (FixedPriceFeedAdapter), making USDv a 1:1 yield-bearing USDC wrapper.
export const UsdcPriceFeedConfig = {
  price: '100000000', // 1.0 at 8 decimals (1e8)
  decimals: 8,
  description: 'USDC / USD (fixed 1.0)',
}

// =============================================================================
// VesperBTC TOKEN CONFIGURATION
// =============================================================================

export const VesperBTCConfig = {
  name: 'Vesper BTC',
  symbol: 'BTCv',
}

// =============================================================================
// VESPER ETH (ETHv) TOKEN CONFIGURATION
// =============================================================================

export const VesperETHConfig = {
  name: 'Vesper ETH',
  symbol: 'ETHv',
}

// =============================================================================
// WETH PRICE FEED CONFIGURATION
// =============================================================================

// ETHv launches with WETH as the only collateral and prices it at a hardcoded
// 1.0 (FixedPriceFeedAdapter), making ETHv a 1:1 yield-bearing WETH wrapper.
export const WethPriceFeedConfig = {
  price: '100000000', // 1.0 at 8 decimals (1e8)
  decimals: 8,
  description: 'WETH / ETH (fixed 1.0)',
}

// =============================================================================
// TREASURY CONFIGURATION
// =============================================================================

export const TreasuryConfig = {
  // Admin transfer delay is hardcoded in contract as 3 days
  // No role is granted to the deployer: the admin grants KEEPER_ROLE, MAINTAINER_ROLE and UMM_ROLE
}

// =============================================================================
// GATEWAY CONFIGURATION
// =============================================================================

export const VesperUSDGatewayConfig = {
  // Maximum total mint limit for PeggedToken
  mintLimit: parseEther('100000000'), // 100M USDv

  // Withdrawal delay period in seconds
  withdrawalDelay: 2 * 60,
}

export const VesperBTCGatewayConfig = {
  // Maximum total mint limit for VesperBTC
  mintLimit: parseEther('1320'), // 1320 VesperBTC, approx 100M USD

  // Withdrawal delay period in seconds
  withdrawalDelay: 2 * 60,
}

export const VesperETHGatewayConfig = {
  // Maximum total mint limit for VesperETH
  mintLimit: parseEther('30000'), // 30,000 ETHv

  // Withdrawal delay period in seconds
  withdrawalDelay: 2 * 60,
}

// =============================================================================
// STAKING VAULT (Staked Vesper USD / sUSDv) CONFIGURATION
// =============================================================================

export const SVesperUSDConfig = {
  name: 'Staked Vesper USD',
  symbol: 'sUSDv',

  // Default cooldown duration is set in contract: 7 days
  // Min: 1 day, Max: 30 days
  // Cooldown is enabled by default
}

// =============================================================================
// STAKING VAULT (sVesperBTC) CONFIGURATION
// =============================================================================

export const SVesperBTCConfig = {
  name: 'Staked Vesper BTC',
  symbol: 'sBTCv',
}

// =============================================================================
// STAKING VAULT (sETHv) CONFIGURATION
// =============================================================================

export const SVesperETHConfig = {
  name: 'Staked Vesper ETH',
  symbol: 'sETHv',
}

// =============================================================================
// YIELD DISTRIBUTOR CONFIGURATION
// =============================================================================

export const YieldDistributorConfig = {
  // Default yield duration is set in contract: 7 days
  // Min: 1 day
  // Admin transfer delay: 3 days (hardcoded in contract)
}

// =============================================================================
// CONTRACT ALIASES (for hardhat-deploy)
// =============================================================================

export const ContractAliases = {
  // Vesper USD (USDv) ecosystem
  VesperUSD: 'VesperUSD',
  VesperUSDTreasury: 'VesperUSDTreasury',
  VesperUSDGateway: 'VesperUSDGateway',
  SVesperUSD: 'SVesperUSD',
  VesperUSDYieldDistributor: 'VesperUSDYieldDistributor',
  VesperUSDYieldManager: 'VesperUSDYieldManager',
  ChainlinkFeedAdapter: 'ChainlinkFeedAdapter',
  DerivedPriceFeedAdapter: 'DerivedPriceFeedAdapter',
  UsdcPriceFeedAdapter: 'UsdcPriceFeedAdapter', // FixedPriceFeedAdapter
  VesperUSDSanctionsList: 'VesperUSDSanctionsList',

  // VesperBTC ecosystem
  VesperBTC: 'VesperBTC',
  VesperBTCTreasury: 'VesperBTCTreasury',
  VesperBTCGateway: 'VesperBTCGateway',
  SVesperBTC: 'SVesperBTC',
  VesperBTCYieldDistributor: 'VesperBTCYieldDistributor',
  VesperBTCYieldManager: 'VesperBTCYieldManager',
  FixedPriceFeedAdapter: 'FixedPriceFeedAdapter',
  VesperBTCSanctionsList: 'VesperBTCSanctionsList',

  // VesperETH (ETHv) ecosystem
  VesperETH: 'VesperETH',
  VesperETHTreasury: 'VesperETHTreasury',
  VesperETHGateway: 'VesperETHGateway',
  SVesperETH: 'SVesperETH',
  VesperETHYieldDistributor: 'VesperETHYieldDistributor',
  VesperETHYieldManager: 'VesperETHYieldManager',
  WethPriceFeedAdapter: 'WethPriceFeedAdapter', // FixedPriceFeedAdapter
  VesperETHSanctionsList: 'VesperETHSanctionsList',
} as const

// =============================================================================
// UPGRADEABLE CONTRACTS CONFIGURATION
// =============================================================================

interface ContractConfig {
  alias: string
  contract: string
}

export const UpgradableContracts: {[key: string]: ContractConfig} = {
  // Vesper USD (USDv) ecosystem
  VesperUSDTreasury: {
    alias: ContractAliases.VesperUSDTreasury,
    contract: 'Treasury',
  },
  VesperUSDGateway: {
    alias: ContractAliases.VesperUSDGateway,
    contract: 'Gateway',
  },
  SVesperUSD: {
    alias: ContractAliases.SVesperUSD,
    contract: 'StakingVault',
  },
  VesperUSDYieldDistributor: {
    alias: ContractAliases.VesperUSDYieldDistributor,
    contract: 'YieldDistributor',
  },

  // VesperBTC ecosystem
  VesperBTCTreasury: {
    alias: ContractAliases.VesperBTCTreasury,
    contract: 'Treasury',
  },
  VesperBTCGateway: {
    alias: ContractAliases.VesperBTCGateway,
    contract: 'Gateway',
  },
  SVesperBTC: {
    alias: ContractAliases.SVesperBTC,
    contract: 'StakingVault',
  },
  VesperBTCYieldDistributor: {
    alias: ContractAliases.VesperBTCYieldDistributor,
    contract: 'YieldDistributor',
  },

  // VesperETH (ETHv) ecosystem
  VesperETHTreasury: {
    alias: ContractAliases.VesperETHTreasury,
    contract: 'Treasury',
  },
  VesperETHGateway: {
    alias: ContractAliases.VesperETHGateway,
    contract: 'Gateway',
  },
  SVesperETH: {
    alias: ContractAliases.SVesperETH,
    contract: 'StakingVault',
  },
  VesperETHYieldDistributor: {
    alias: ContractAliases.VesperETHYieldDistributor,
    contract: 'YieldDistributor',
  },
}

// =============================================================================
// NON-UPGRADEABLE CONTRACTS CONFIGURATION
// =============================================================================
export const NonUpgradableContracts: {[key: string]: ContractConfig} = {
  // Vesper USD (USDv) ecosystem
  VesperUSD: {alias: ContractAliases.VesperUSD, contract: 'PeggedToken'},
  VesperUSDYieldManager: {alias: ContractAliases.VesperUSDYieldManager, contract: 'YieldManager'},
  UsdcPriceFeedAdapter: {alias: ContractAliases.UsdcPriceFeedAdapter, contract: 'FixedPriceFeedAdapter'},
  VesperUSDSanctionsList: {alias: ContractAliases.VesperUSDSanctionsList, contract: 'SanctionsList'},

  // VesperBTC ecosystem
  VesperBTC: {alias: ContractAliases.VesperBTC, contract: 'PeggedToken'},
  VesperBTCYieldManager: {alias: ContractAliases.VesperBTCYieldManager, contract: 'YieldManager'},
  FixedPriceFeedAdapter: {alias: ContractAliases.FixedPriceFeedAdapter, contract: 'FixedPriceFeedAdapter'},
  DerivedPriceFeedAdapter: {alias: ContractAliases.DerivedPriceFeedAdapter, contract: 'DerivedPriceFeedAdapter'},
  VesperBTCSanctionsList: {alias: ContractAliases.VesperBTCSanctionsList, contract: 'SanctionsList'},

  // VesperETH (ETHv) ecosystem
  VesperETH: {alias: ContractAliases.VesperETH, contract: 'PeggedToken'},
  VesperETHYieldManager: {alias: ContractAliases.VesperETHYieldManager, contract: 'YieldManager'},
  WethPriceFeedAdapter: {alias: ContractAliases.WethPriceFeedAdapter, contract: 'FixedPriceFeedAdapter'},
  VesperETHSanctionsList: {alias: ContractAliases.VesperETHSanctionsList, contract: 'SanctionsList'},
}
