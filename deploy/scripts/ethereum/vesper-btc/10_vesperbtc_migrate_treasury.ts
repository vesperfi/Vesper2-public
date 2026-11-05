import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {ContractAliases, NonUpgradableContracts} from '../../../helpers'
import {migrateTreasuryIfRequested} from '../../../helpers/treasury-migration'
import {gatewaySetup} from './04_vesperbtc_gateway'

const {VesperBTC, VesperBTCTreasury, VesperBTCYieldDistributor} = ContractAliases

/**
 * Migrate BTCv collateral to a new Treasury that mirrors the live one
 *
 * Opt-in with MIGRATE_TREASURY=true: deploys the compiled Treasury and stages a Safe batch that copies the live
 * collateral config, settings and role holders onto it, then calls updateTreasury and migrate, and ends with the
 * Gateway upgrade and, when the YieldManager code changed, the move of its roles to a redeployed one. Execute the
 * batch as one Safe transaction, then re-run the deploy to verify the copy. See docs/TREASURY_MIGRATION.md.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  await migrateTreasuryIfRequested(hre, {
    peggedTokenAlias: VesperBTC,
    treasuryAlias: VesperBTCTreasury,
    gateway: gatewaySetup,
    yieldManager: {
      contractConfig: NonUpgradableContracts.VesperBTCYieldManager,
      yieldDistributorAlias: VesperBTCYieldDistributor,
    },
  })
}

// No `dependencies`: running them would redeploy drifted contracts; it reads the artifacts.
func.tags = ['MigrateVesperBTCTreasury']

export default func
