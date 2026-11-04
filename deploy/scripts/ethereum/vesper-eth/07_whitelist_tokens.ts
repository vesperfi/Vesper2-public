import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {ContractAliases} from '../../../helpers'
import {stageSafeTx} from '@bloq/safe-ops/hardhat'
import {isTreasuryMigrationPending} from '../../../helpers/treasury-migration'
import {readAs} from '../../../helpers/typed'
import Address from '../../../helpers/address'

const {VesperETH, VesperETHTreasury, WethPriceFeedAdapter} = ContractAliases

// 24 hours in seconds
const TWENTY_FOUR_HOURS = 24 * 60 * 60

/**
 * Whitelist WETH in the VesperETH Treasury
 *
 * Oracle:
 * - WETH: WethPriceFeedAdapter (WETH/ETH = 1.0, hardcoded FixedPriceFeedAdapter)
 *
 * Vault: set VESPER_VAULT_WETH in deploy/config.ts before running on mainnet.
 * While it is the zero-address placeholder this step is skipped gracefully.
 *
 * Note: Requires DEFAULT_ADMIN_ROLE on VesperETHTreasury.
 * On production networks, transactions will be batched for multisig execution.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  // Skip on non-mainnet networks (tokens don't exist on local hardhat)
  if (['hardhat'].includes(hre.network.name)) {
    console.log('Skipping VesperETHWhitelistTokens on local network (mainnet addresses not available)')
    return
  }

  // The migration batch copies the live collateral config onto the new Treasury; this list is not that config
  if (await isTreasuryMigrationPending(hre, {peggedTokenAlias: VesperETH, treasuryAlias: VesperETHTreasury})) {
    console.log('Skipping VesperETHWhitelistTokens: a VesperETHTreasury migration is pending')
    return
  }

  const {deployments} = hre
  const {execute, get} = deployments

  // The Treasury's default admin: the deployer before the handoff, the Safe after it (calls from the Safe are staged)
  const admin = await readAs<string>(hre, VesperETHTreasury, 'defaultAdmin')

  const {address: wethOracleAddress} = await get(WethPriceFeedAdapter)

  const WHITELIST_TOKENS = [
    {
      name: 'WETH',
      token: Address.WETH,
      vault: Address.VESPER_VAULT_WETH,
      oracle: wethOracleAddress,
      stalePeriod: TWENTY_FOUR_HOURS,
    },
  ]

  for (const tokenConfig of WHITELIST_TOKENS) {
    const {name, token, vault, oracle, stalePeriod} = tokenConfig

    // Skip tokens whose vault isn't configured yet — fail gracefully instead of
    // reverting in addToWhitelist (covers both the empty placeholder and zero address).
    if (!vault || vault === '0x0000000000000000000000000000000000000000') {
      console.log(`Skipping ${name}: vault address not configured in deploy/config.ts`)
      continue
    }

    // Check if token is already whitelisted
    const isWhitelisted = await readAs<boolean>(hre, VesperETHTreasury, 'isWhitelistedToken', token)

    if (!isWhitelisted) {
      console.log(`Adding ${name} to VesperETHTreasury whitelist...`)
      console.log(`  Token: ${token}`)
      console.log(`  Vault: ${vault}`)
      console.log(`  Oracle: ${oracle}`)
      console.log(`  Stale Period: ${stalePeriod} seconds (${stalePeriod / 3600} hours)`)

      await stageSafeTx(hre, () =>
        execute(VesperETHTreasury, {from: admin, log: true}, 'addToWhitelist', token, vault, oracle, stalePeriod),
      )
    } else {
      console.log(`${name} is already whitelisted in VesperETHTreasury`)
    }
  }
}

func.tags = ['VesperETHWhitelistTokens']
func.dependencies = [VesperETHTreasury, WethPriceFeedAdapter]

export default func
