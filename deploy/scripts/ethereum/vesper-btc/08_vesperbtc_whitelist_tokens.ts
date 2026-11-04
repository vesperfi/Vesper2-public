import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {ContractAliases} from '../../../helpers'
import {stageSafeTx} from '@bloq/safe-ops/hardhat'
import {isTreasuryMigrationPending} from '../../../helpers/treasury-migration'
import {readAs} from '../../../helpers/typed'
import Address from '../../../helpers/address'

const {VesperBTC, VesperBTCTreasury, FixedPriceFeedAdapter, DerivedPriceFeedAdapter} = ContractAliases

const TWENTY_FOUR_HOURS = 24 * 60 * 60

/**
 * Whitelist WBTC and cbBTC in the VesperBTC Treasury
 *
 * Oracles:
 * - WBTC:  FixedPriceFeedAdapter  (WBTC/BTC = 1.0, hardcoded)
 * - cbBTC: DerivedPriceFeedAdapter (cbBTC/USD ÷ BTC/USD = cbBTC/BTC)
 *
 * Vaults: set WBTC_VAULT and CBBTC_VAULT in deploy/config.ts before running on mainnet.
 *
 * Note: Requires DEFAULT_ADMIN_ROLE on VesperBTCTreasury.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  if (['hardhat'].includes(hre.network.name)) {
    console.log('Skipping VesperBTCWhitelistTokens on local network (mainnet addresses not available)')
    return
  }

  // The migration batch copies the live collateral config onto the new Treasury; this list is not that config
  if (await isTreasuryMigrationPending(hre, {peggedTokenAlias: VesperBTC, treasuryAlias: VesperBTCTreasury})) {
    console.log('Skipping VesperBTCWhitelistTokens: a VesperBTCTreasury migration is pending')
    return
  }

  const {deployments} = hre
  const {execute, get} = deployments

  // The Treasury's default admin: the deployer before the handoff, the Safe after it (calls from the Safe are staged)
  const admin = await readAs<string>(hre, VesperBTCTreasury, 'defaultAdmin')

  const {address: wbtcOracleAddress} = await get(FixedPriceFeedAdapter)
  const {address: cbBtcOracleAddress} = await get(DerivedPriceFeedAdapter)

  const WHITELIST_TOKENS = [
    {
      name: 'WBTC',
      token: Address.WBTC,
      vault: Address.VESPER_VAULT_WBTC,
      oracle: wbtcOracleAddress,
      stalePeriod: TWENTY_FOUR_HOURS,
    },
    {
      name: 'cbBTC',
      token: Address.CBBTC,
      vault: Address.VESPER_VAULT_CBBTC,
      oracle: cbBtcOracleAddress,
      stalePeriod: TWENTY_FOUR_HOURS,
    },
  ]

  for (const tokenConfig of WHITELIST_TOKENS) {
    const {name, token, vault, oracle, stalePeriod} = tokenConfig

    if (vault === '0x0000000000000000000000000000000000000000') {
      console.log(`Skipping ${name}: vault address not configured in deploy/config.ts`)
      continue
    }

    const isWhitelisted = await readAs<boolean>(hre, VesperBTCTreasury, 'isWhitelistedToken', token)

    if (!isWhitelisted) {
      console.log(`Adding ${name} to VesperBTCTreasury whitelist...`)
      console.log(`  Token: ${token}`)
      console.log(`  Vault: ${vault}`)
      console.log(`  Oracle: ${oracle}`)
      console.log(`  Stale Period: ${stalePeriod} seconds (${stalePeriod / 3600} hours)`)

      await stageSafeTx(hre, () =>
        execute(VesperBTCTreasury, {from: admin, log: true}, 'addToWhitelist', token, vault, oracle, stalePeriod),
      )
    } else {
      console.log(`${name} is already whitelisted in VesperBTCTreasury`)
    }
  }
}

func.tags = ['VesperBTCWhitelistTokens']
func.dependencies = [VesperBTCTreasury, FixedPriceFeedAdapter, DerivedPriceFeedAdapter]

export default func
