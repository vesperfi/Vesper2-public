import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployUpgradable, UpgradableContracts, ContractAliases} from '../../../helpers'
import {isTreasuryMigrated} from '../../../helpers/treasury-migration'
import {SVesperUSDConfig} from '../../../config'
import Address from '../../../helpers/address'

const {VesperUSD, SVesperUSD} = ContractAliases

/**
 * Deploy StakingVault (sUSDv) - UPGRADEABLE
 *
 * This is an UPGRADEABLE contract via OpenZeppelin v5 TransparentProxy pattern.
 * Uses the default OZ v5 ProxyAdmin (auto-created by the proxy, owned by GOVERNOR).
 *
 * Initialize args:
 * - asset_: Address of the underlying asset (PeggedToken/USDv)
 * - name_: "Staked Vesper USD"
 * - symbol_: "sUSDv"
 * - owner_: GOVERNOR (multisig) or deployer on local networks
 *
 * The StakingVault:
 * - ERC4626 yield-bearing vault
 * - Has cooldown mechanism for withdrawals (7 days default)
 * - Whitelisted addresses can withdraw instantly
 * - Integrates with YieldDistributor for drip yield
 *
 * After deployment:
 * 1. Deploy YieldDistributor
 * 2. Call StakingVault.updateYieldDistributor(yieldDistributor)
 * 3. Configure VaultRewards if needed
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  const {deployments, getNamedAccounts} = hre
  const {get} = deployments
  const {deployer} = await getNamedAccounts()

  // Get the deployed PeggedToken (USDv) address as underlying asset
  const {address: vesperUSDAddress} = await get(VesperUSD)

  // Use deployer as owner on local networks, GOVERNOR on production
  const owner = ['hardhat', 'localhost'].includes(hre.network.name) ? deployer : Address.GOVERNOR || deployer

  // The StakingVault checks sanctions through the Treasury, which a Treasury from before the migration cannot do
  if (!(await isTreasuryMigrated(hre, VesperUSD))) {
    console.log(`${SVesperUSD}: the live Treasury predates the migration, leaving the upgrade until it has run`)
    return
  }

  await deployUpgradable({
    hre,
    contractConfig: UpgradableContracts.SVesperUSD,
    initializeArgs: [
      vesperUSDAddress, // asset_
      SVesperUSDConfig.name, // name_
      SVesperUSDConfig.symbol, // symbol_
      owner, // owner_
    ],
  })
}

func.tags = [SVesperUSD]
func.dependencies = [VesperUSD]

export default func
