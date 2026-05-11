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
    // Governance - UPDATE BEFORE MAINNET DEPLOYMENT
    GOVERNOR: '0xE173b056eF552c7322040703dDfC1e0638A575d3',
    GNOSIS_SAFE_ADDRESS: '0x0000000000000000000000000000000000000000',

    // Chainlink feeds
    CHAINLINK_BTC_USD_FEED: '0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c',
    CHAINLINK_CBBTC_USD_FEED: '0x2665701293fCbEB223D11A08D826563EDcCE423A',

    // Tokens
    WBTC: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
    CBBTC: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf',

    VESPER_VAULT_WBTC: '0x30c410D92e54B2b492D725D6CEBed98891817C91',
    VESPER_VAULT_CBBTC: '0xD954d72D885f8409bCBe3f15ad2fc3EcA4a5Ba33',
    VESPER_VAULT_HemiBTC: '0x54b8a87c9f85Dd2515CaAE1fad2dd85199900076',
  },

  // Hardhat local network - mirrors mainnet for fork testing
  31337: {
    GOVERNOR: '0x0000000000000000000000000000000000000000',
    GNOSIS_SAFE_ADDRESS: '0x0000000000000000000000000000000000000000',

    // Chainlink feeds
    CHAINLINK_BTC_USD_FEED: '0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c',
    CHAINLINK_CBBTC_USD_FEED: '0x0000000000000000000000000000000000000000',

    // Tokens
    WBTC: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
    CBBTC: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf',

    // VesperBTC yield vaults
    VESPER_VAULT_WBTC: '0x30c410D92e54B2b492D725D6CEBed98891817C91',
    VESPER_VAULT_CBBTC: '0xD954d72D885f8409bCBe3f15ad2fc3EcA4a5Ba33',
    VESPER_VAULT_HemiBTC: '0x54b8a87c9f85Dd2515CaAE1fad2dd85199900076',
  },
}

// =============================================================================
// PEGGED TOKEN (VesperUSD) CONFIGURATION
// =============================================================================

export const PeggedTokenConfig = {
  name: 'Vesper USD',
  symbol: 'VesperUSD',
}

// =============================================================================
// VesperBTC TOKEN CONFIGURATION
// =============================================================================

export const VesperBTCConfig = {
  name: 'Vesper BTC',
  symbol: 'VesperBTC',
}

// =============================================================================
// TREASURY CONFIGURATION
// =============================================================================

export const TreasuryConfig = {
  // Admin transfer delay is hardcoded in contract as 3 days
  // Initial roles granted to deployer: KEEPER_ROLE, MAINTAINER_ROLE
}

// =============================================================================
// GATEWAY CONFIGURATION
// =============================================================================

export const GatewayConfig = {
  // Maximum total mint limit for PeggedToken
  mintLimit: parseEther('100000000'), // 100M VesperUSD

  // Withdrawal delay period in seconds
  withdrawalDelay: 2 * 60,
}

export const VesperBTCGatewayConfig = {
  // Maximum total mint limit for VesperBTC
  mintLimit: parseEther('1320'), // 1320 VesperBTC, approx 100M USD

  // Withdrawal delay period in seconds
  withdrawalDelay: 2 * 60,
}

// =============================================================================
// STAKING VAULT (sVesperUSD) CONFIGURATION
// =============================================================================

export const StakingVaultConfig = {
  name: 'Staked Vesper USD',
  symbol: 'sVesperUSD',

  // Default cooldown duration is set in contract: 7 days
  // Min: 1 day, Max: 30 days
  // Cooldown is enabled by default
}

// =============================================================================
// STAKING VAULT (sVesperBTC) CONFIGURATION
// =============================================================================

export const SVesperBTCConfig = {
  name: 'Staked Vesper BTC',
  symbol: 'sVesperBTC',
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
  // VesperUSD ecosystem
  PeggedToken: 'PeggedToken',
  Treasury: 'Treasury',
  Gateway: 'Gateway',
  StakingVault: 'StakingVault',
  YieldDistributor: 'YieldDistributor',
  ChainlinkFeedAdapter: 'ChainlinkFeedAdapter',
  DerivedPriceFeedAdapter: 'DerivedPriceFeedAdapter',

  // VesperBTC ecosystem
  VesperBTC: 'VesperBTC',
  VesperBTCTreasury: 'VesperBTCTreasury',
  VesperBTCGateway: 'VesperBTCGateway',
  SVesperBTC: 'SVesperBTC',
  VesperBTCYieldDistributor: 'VesperBTCYieldDistributor',
  FixedPriceFeedAdapter: 'FixedPriceFeedAdapter',
} as const

// =============================================================================
// UPGRADEABLE CONTRACTS CONFIGURATION
// =============================================================================

interface ContractConfig {
  alias: string
  contract: string
}

export const UpgradableContracts: {[key: string]: ContractConfig} = {
  // VesperUSD ecosystem
  Gateway: {
    alias: 'Gateway',
    contract: 'Gateway',
  },
  StakingVault: {
    alias: 'StakingVault',
    contract: 'StakingVault',
  },
  YieldDistributor: {
    alias: 'YieldDistributor',
    contract: 'YieldDistributor',
  },

  // VesperBTC ecosystem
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
}

// =============================================================================
// HELPER FUNCTION TO GET ADDRESSES BY CHAIN ID
// =============================================================================

export const getNetworkAddresses = (chainId: number): NetworkAddresses => {
  const addresses = NetworkAddresses[chainId]
  if (!addresses) {
    // Default to mainnet addresses if chain not found
    return NetworkAddresses[1]
  }
  return addresses
}
