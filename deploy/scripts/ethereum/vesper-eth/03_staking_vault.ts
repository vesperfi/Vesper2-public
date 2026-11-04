import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {deployUpgradable, UpgradableContracts, ContractAliases} from '../../../helpers'
import {isTreasuryMigrated} from '../../../helpers/treasury-migration'
import {SVesperETHConfig} from '../../../config'
import Address from '../../../helpers/address'

const {VesperETH, SVesperETH} = ContractAliases

/**
 * Deploy StakingVault as sETHv — UPGRADEABLE
 *
 * This is an UPGRADEABLE contract via OpenZeppelin v5 TransparentProxy pattern.
 * Uses the default OZ v5 ProxyAdmin (auto-created by the proxy, owned by GOVERNOR).
 *
 * Initialize args:
 * - asset_: Address of the underlying asset (PeggedToken/ETHv)
 * - name_: "Staked Vesper ETH"
 * - symbol_: "sETHv"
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

  // Get the deployed PeggedToken (ETHv) address as underlying asset
  const {address: vesperETHAddress} = await get(VesperETH)

  // Use deployer as owner on local networks, GOVERNOR on production
  const owner = ['hardhat', 'localhost'].includes(hre.network.name) ? deployer : Address.GOVERNOR || deployer

  // The StakingVault checks sanctions through the Treasury, which a Treasury from before the migration cannot do
  if (!(await isTreasuryMigrated(hre, VesperETH))) {
    console.log(`${SVesperETH}: the live Treasury predates the migration, leaving the upgrade until it has run`)
    return
  }

  await deployUpgradable({
    hre,
    contractConfig: UpgradableContracts.SVesperETH,
    initializeArgs: [
      vesperETHAddress, // asset_
      SVesperETHConfig.name, // name_
      SVesperETHConfig.symbol, // symbol_
      owner, // owner_
    ],
  })
}

func.tags = [SVesperETH]
func.dependencies = [VesperETH]

export default func
