import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {ContractAliases} from '../../../helpers'
import {saveForMultiSigBatchExecution} from '../../../helpers/gnosis-safe'
import Address from '../../../helpers/address'

const {VesperUSDTreasury, UsdcPriceFeedAdapter} = ContractAliases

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

  const {deployments, getNamedAccounts} = hre
  const {read, execute, catchUnknownSigner, get} = deployments
  const {deployer} = await getNamedAccounts()

  // Use deployer on local networks, GOVERNOR on production
  const admin = ['hardhat', 'localhost'].includes(hre.network.name) ? deployer : Address.GOVERNOR || deployer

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
    const isWhitelisted = await read(VesperUSDTreasury, 'isWhitelistedToken', token)

    if (!isWhitelisted) {
      console.log(`Adding ${name} to Treasury whitelist...`)
      console.log(`  Token: ${token}`)
      console.log(`  Vault: ${vault}`)
      console.log(`  Oracle: ${oracle}`)
      console.log(`  Stale Period: ${stalePeriod} seconds (${stalePeriod / 3600} hours)`)

      const multiSigTx = await catchUnknownSigner(
        execute(VesperUSDTreasury, {from: admin, log: true}, 'addToWhitelist', token, vault, oracle, stalePeriod),
        {log: true},
      )

      if (multiSigTx) {
        await saveForMultiSigBatchExecution(multiSigTx)
      }
    } else {
      console.log(`${name} is already whitelisted in Treasury`)
    }
  }
}

func.tags = ['WhitelistTokens']
func.dependencies = [VesperUSDTreasury, UsdcPriceFeedAdapter]

export default func
