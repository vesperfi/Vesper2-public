import {DeployFunction} from 'hardhat-deploy/types'
import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {proposeStagedSafeBatches} from '@bloq/safe-ops/hardhat'

/**
 * Proposes the owner txs this run staged for the Safe (`safe-batches/<network>/`), as one batch per Safe
 *
 * This is the FINAL deployment script that runs at the end.
 *
 * On local networks (hardhat, localhost, or any Hardhat/Anvil node): rehearses each batch through the real Safe
 * (impersonated owners approve, then `execTransaction` via MultiSendCallOnly) and keeps the file.
 *
 * On production networks: proposes each batch to the Safe Transaction Service and deletes the file. Calls already
 * pending or executed are not proposed again; see `npx hardhat safe:list` for what is staged.
 */
const func: DeployFunction = async (hre: HardhatRuntimeEnvironment) => {
  await proposeStagedSafeBatches(hre)
}

func.tags = ['MultisigTxs']
func.runAtTheEnd = true

export default func
