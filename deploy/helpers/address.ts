import hre from 'hardhat'
import {getNetworkAddresses} from '../config'

const {chainId} = hre.network.config

// Re-export addresses from centralized config
export default getNetworkAddresses(chainId!)
