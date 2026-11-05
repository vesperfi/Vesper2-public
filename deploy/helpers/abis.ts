import {BaseContract, BigNumber, CallOverrides} from 'ethers'

/*
 * Minimal ABIs, readable through any Vesper2 implementation version, each next to the interface stating what ethers
 * v5 decodes it to: uint48 and smaller decode to a number, wider integers to a BigNumber, a tuple to a Result with its
 * named fields. `contractAs` does not check an interface against its ABI, so keep each entry and its line together.
 */

export const TREASURY_ABI = [
  'function NAME() view returns (string)',
  'function owner() view returns (address)',
  'function defaultAdmin() view returns (address)',
  'function gateway() view returns (address)',
  'function PEGGED_TOKEN() view returns (address)',
  'function swapper() view returns (address)',
  'function priceTolerance() view returns (uint256)',
  'function whitelistedTokens() view returns (address[])',
  'function isWhitelistedToken(address token_) view returns (bool)',
  'function tokenConfig(address token_) view returns (address vault, address oracle, uint256 stalePeriod, bool depositActive, bool withdrawActive, uint8 decimals)',
  'function pegBand(address token_) view returns (uint256)',
  'function hasRole(bytes32 role, address account) view returns (bool)',
  'function KEEPER_ROLE() view returns (bytes32)',
  'function UMM_ROLE() view returns (bytes32)',
  'function MAINTAINER_ROLE() view returns (bytes32)',
  'function defaultAdminDelay() view returns (uint48)',
  'function pendingDefaultAdmin() view returns (address newAdmin, uint48 schedule)',
  'function pendingDefaultAdminDelay() view returns (uint48 newDelay, uint48 schedule)',
  'function reserve() view returns (uint256)',
  'function withdrawable(address token_) view returns (uint256)',
  'function getPrice(address token_) view returns (uint256 latestPrice, uint256 unitPrice)',
  // Setters the migration batch encodes by name
  'function addToWhitelist(address token_, address vault_, address oracle_, uint256 stalePeriod_)',
  'function grantRole(bytes32 role, address account)',
  'function revokeRole(bytes32 role, address account)',
  'function updatePegBand(address token_, uint256 newPegBand_)',
  'function updatePriceTolerance(uint256 newPriceTolerance_)',
  'function updateSwapper(address swapper_)',
  'function setDepositActive(address token_, bool active_)',
  'function setWithdrawActive(address token_, bool active_)',
  // 1.0.0 only: hands custody to the new Treasury
  'function migrate(address newTreasury_)',
  'event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender)',
  'event Migrated(address indexed newTreasury)',
]

/** `tokenConfig` as ethers decodes it */
export interface TokenConfig {
  vault: string
  oracle: string
  stalePeriod: BigNumber
  depositActive: boolean
  withdrawActive: boolean
  decimals: number
}

/** Where a token's peg band is read: the Treasury since the migration, the Gateway before it */
export interface PegBandReader extends BaseContract {
  pegBand(token: string, overrides?: CallOverrides): Promise<BigNumber>
}

/** The getters TREASURY_ABI promises */
export interface TreasuryReader extends PegBandReader {
  NAME(overrides?: CallOverrides): Promise<string>
  owner(overrides?: CallOverrides): Promise<string>
  defaultAdmin(overrides?: CallOverrides): Promise<string>
  gateway(overrides?: CallOverrides): Promise<string>
  PEGGED_TOKEN(overrides?: CallOverrides): Promise<string>
  swapper(overrides?: CallOverrides): Promise<string>
  priceTolerance(overrides?: CallOverrides): Promise<BigNumber>
  whitelistedTokens(overrides?: CallOverrides): Promise<string[]>
  isWhitelistedToken(token: string, overrides?: CallOverrides): Promise<boolean>
  tokenConfig(token: string, overrides?: CallOverrides): Promise<TokenConfig>
  hasRole(role: string, account: string, overrides?: CallOverrides): Promise<boolean>
  KEEPER_ROLE(overrides?: CallOverrides): Promise<string>
  UMM_ROLE(overrides?: CallOverrides): Promise<string>
  MAINTAINER_ROLE(overrides?: CallOverrides): Promise<string>
  defaultAdminDelay(overrides?: CallOverrides): Promise<number>
  pendingDefaultAdmin(overrides?: CallOverrides): Promise<[newAdmin: string, schedule: number]>
  pendingDefaultAdminDelay(overrides?: CallOverrides): Promise<[newDelay: number, schedule: number]>
  reserve(overrides?: CallOverrides): Promise<BigNumber>
  withdrawable(token: string, overrides?: CallOverrides): Promise<BigNumber>
  getPrice(token: string, overrides?: CallOverrides): Promise<[latestPrice: BigNumber, unitPrice: BigNumber]>
}

export const GATEWAY_ABI = [
  'function owner() view returns (address)',
  // A Treasury from before the migration has no peg band: the Gateway held it
  'function pegBand(address token_) view returns (uint256)',
]

export interface GatewayReader extends PegBandReader {
  owner(overrides?: CallOverrides): Promise<string>
}

export const PEGGED_TOKEN_ABI = [
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function owner() view returns (address)',
  'function gateway() view returns (address)',
  'function treasury() view returns (address)',
  'function updateTreasury(address newTreasury_)',
]

export interface PeggedTokenReader extends BaseContract {
  name(overrides?: CallOverrides): Promise<string>
  symbol(overrides?: CallOverrides): Promise<string>
  owner(overrides?: CallOverrides): Promise<string>
  gateway(overrides?: CallOverrides): Promise<string>
  treasury(overrides?: CallOverrides): Promise<string>
}

export const ERC20_ABI = [
  'function symbol() view returns (string)',
  'function balanceOf(address account_) view returns (uint256)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
]

export interface Erc20Reader extends BaseContract {
  symbol(overrides?: CallOverrides): Promise<string>
  balanceOf(account: string, overrides?: CallOverrides): Promise<BigNumber>
}

// The YieldDistributor hands DISTRIBUTOR_ROLE to the YieldManager; the migration batch moves it to a redeployed one
export const YIELD_DISTRIBUTOR_ABI = [
  'function owner() view returns (address)',
  'function hasRole(bytes32 role, address account) view returns (bool)',
  'function DISTRIBUTOR_ROLE() view returns (bytes32)',
  'function grantRole(bytes32 role, address account)',
  'function revokeRole(bytes32 role, address account)',
]

export interface YieldDistributorReader extends BaseContract {
  owner(overrides?: CallOverrides): Promise<string>
  hasRole(role: string, account: string, overrides?: CallOverrides): Promise<boolean>
  DISTRIBUTOR_ROLE(overrides?: CallOverrides): Promise<string>
}

export const OWNABLE_ABI = ['function owner() view returns (address)']

export interface OwnableReader extends BaseContract {
  owner(overrides?: CallOverrides): Promise<string>
}

// The yield vaults are not in this repo: a whitelisted-depositor vault gates deposits and withdrawals
export const YIELD_VAULT_ABI = [
  'function isWhitelisted(address account_) view returns (bool)',
  'function owner() view returns (address)',
  'function maintainers() view returns (address[])',
  'function addToWhitelist(address account_)',
  'function removeFromWhitelist(address account_)',
]

export interface YieldVaultReader extends BaseContract {
  isWhitelisted(account: string, overrides?: CallOverrides): Promise<boolean>
  owner(overrides?: CallOverrides): Promise<string>
  maintainers(overrides?: CallOverrides): Promise<string[]>
}
