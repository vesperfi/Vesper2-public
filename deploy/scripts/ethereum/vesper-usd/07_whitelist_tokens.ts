import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {ContractAliases} from '../../../helpers'
import {stageSafeTx} from '@bloq/safe-ops/hardhat'
import {isTreasuryMigrationPending} from '../../../helpers/treasury-migration'
import {readAs} from '../../../helpers/typed'

const {VesperUSD, VesperUSDTreasury, UsdcPriceFeedAdapter} = ContractAliases

// 24 hours in seconds
const TWENTY_FOUR_HOURS = 24 * 60 * 60

// Whitelisted tokens configuration
const WHITELIST_TOKENS = [
  {
    name: 'USDC',
    token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    vault: '0x3aEd4dd0b5ba616156Fa352274670c18D2Ec2A81', // Vesper Whitelisted Vault USDC
    stalePeriod: TWENTY_FOUR_HOURS,
  },
]

/**
 * Whitelist tokens in Treasury
 *
 * Adds approved tokens to the Treasury whitelist with their associated:
 * - Vault address (where tokens are deposited)
 * - Chainlink oracle address (for price feeds)
 * - Stale period (maximum oracle data age)
 *
 * Note: Requires DEFAULT_ADMIN_ROLE on Treasury.
 * On production networks, transactions will be batched for multisig execution.
 *
 * IMPORTANT: This script only runs on mainnet or forked networks since
 * it references mainnet contract addresses (USDC, USDT, vaults, oracles).
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  // Skip on non-mainnet networks (tokens don't exist on local hardhat)
  if (['hardhat'].includes(hre.network.name)) {
    console.log('Skipping WhitelistTokens on local network (mainnet addresses not available)')
    return
  }

  // The migration batch copies the live collateral config onto the new Treasury; this list is not that config
  if (await isTreasuryMigrationPending(hre, {peggedTokenAlias: VesperUSD, treasuryAlias: VesperUSDTreasury})) {
    console.log('Skipping WhitelistTokens: a VesperUSDTreasury migration is pending')
    return
  }

  const {deployments} = hre
  const {execute, get} = deployments

  // The Treasury's default admin: the deployer before the handoff, the Safe after it (calls from the Safe are staged)
  const admin = await readAs<string>(hre, VesperUSDTreasury, 'defaultAdmin')

  // Resolve oracles from deployed adapters (USDC -> FixedPriceFeedAdapter @ 1.0)
  const {address: usdcOracle} = await get(UsdcPriceFeedAdapter)
  const oracleByToken: Record<string, string> = {
    USDC: usdcOracle,
  }

  for (const tokenConfig of WHITELIST_TOKENS) {
    const {name, token, vault, stalePeriod} = tokenConfig
    const oracle = oracleByToken[name]

    // Skip tokens whose vault isn't configured yet — fail gracefully instead of
    // reverting in addToWhitelist (covers both the empty placeholder and zero address).
    if (!vault || vault === '0x0000000000000000000000000000000000000000') {
      console.log(`Skipping ${name}: vault address not configured in deploy/config.ts`)
      continue
    }

    // Check if token is already whitelisted
    const isWhitelisted = await readAs<boolean>(hre, VesperUSDTreasury, 'isWhitelistedToken', token)

    if (!isWhitelisted) {
      console.log(`Adding ${name} to Treasury whitelist...`)
      console.log(`  Token: ${token}`)
      console.log(`  Vault: ${vault}`)
      console.log(`  Oracle: ${oracle}`)
      console.log(`  Stale Period: ${stalePeriod} seconds (${stalePeriod / 3600} hours)`)

      await stageSafeTx(hre, () =>
        execute(VesperUSDTreasury, {from: admin, log: true}, 'addToWhitelist', token, vault, oracle, stalePeriod),
      )
    } else {
      console.log(`${name} is already whitelisted in Treasury`)
    }
  }
}

func.tags = ['WhitelistTokens']
func.dependencies = [VesperUSDTreasury, UsdcPriceFeedAdapter]

export default func
