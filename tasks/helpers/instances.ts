import {HardhatRuntimeEnvironment} from 'hardhat/types'
import {ContractAliases} from '../../deploy/config'

export interface InstanceAliases {
  PeggedToken: string
  Treasury: string
  Gateway: string
  StakingVault: string
  YieldDistributor: string
  YieldManager: string
}

/**
 * Deployment alias of each role, per Vesper2 instance. The key is also the instance's `releases/<instance>` directory.
 * Every alias derives from the pegged token's alias (VesperUSD → VesperUSDTreasury, SVesperUSD, …).
 */
export const INSTANCES: Record<string, InstanceAliases> = {
  'vesper-usd': {
    PeggedToken: ContractAliases.VesperUSD,
    Treasury: ContractAliases.VesperUSDTreasury,
    Gateway: ContractAliases.VesperUSDGateway,
    StakingVault: ContractAliases.SVesperUSD,
    YieldDistributor: ContractAliases.VesperUSDYieldDistributor,
    YieldManager: ContractAliases.VesperUSDYieldManager,
  },
  'vesper-btc': {
    PeggedToken: ContractAliases.VesperBTC,
    Treasury: ContractAliases.VesperBTCTreasury,
    Gateway: ContractAliases.VesperBTCGateway,
    StakingVault: ContractAliases.SVesperBTC,
    YieldDistributor: ContractAliases.VesperBTCYieldDistributor,
    YieldManager: ContractAliases.VesperBTCYieldManager,
  },
  'vesper-eth': {
    PeggedToken: ContractAliases.VesperETH,
    Treasury: ContractAliases.VesperETHTreasury,
    Gateway: ContractAliases.VesperETHGateway,
    StakingVault: ContractAliases.SVesperETH,
    YieldDistributor: ContractAliases.VesperETHYieldDistributor,
    YieldManager: ContractAliases.VesperETHYieldManager,
  },
}

/** Instances whose pegged token is deployed on the current network (vesper-btc is not live on ethereum yet) */
export const deployedInstances = async (hre: HardhatRuntimeEnvironment): Promise<Record<string, InstanceAliases>> => {
  const deployed: Record<string, InstanceAliases> = {}
  for (const [name, aliases] of Object.entries(INSTANCES)) {
    if (await hre.deployments.getOrNull(aliases.PeggedToken)) deployed[name] = aliases
  }
  return deployed
}

/**
 * Proxy aliases of the deployed instances' upgradeable contracts. A Treasury counts once it sits behind a proxy: a
 * live one deployed before the Treasury became upgradeable is a plain contract until its migration.
 */
export const deployedProxyAliases = async (hre: HardhatRuntimeEnvironment): Promise<string[]> => {
  const aliases: string[] = []
  for (const {Treasury, Gateway, StakingVault, YieldDistributor} of Object.values(await deployedInstances(hre))) {
    if (await hre.deployments.getOrNull(`${Treasury}_Proxy`)) aliases.push(Treasury)
    aliases.push(Gateway, StakingVault, YieldDistributor)
  }
  return aliases
}
