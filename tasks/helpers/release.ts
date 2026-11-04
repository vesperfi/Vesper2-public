/**
 * A release manifest, releases/<instance>/<network>-<version>.json: written by the create-release task and read by the
 * e2e suite (test/e2e/deployed-contracts.test.ts) and scripts/run-e2e-tests.sh. Contracts are keyed by role; the
 * deployment aliases stay internal to the deploy layer.
 */

export interface ReleaseContract {
  address: string
  // Set for upgradeable contracts, i.e. those with a ProxyAdmin deployment
  implementation?: string
  proxyAdmin?: string
}

export interface ReleaseToken {
  symbol: string
  token: string
  vault: string
  oracle: string
  stalePeriod: number
}

export interface ReleaseManifest {
  version: string
  notes?: string
  network: string
  chainId?: number
  instance: string
  contracts: {
    PeggedToken: ReleaseContract & {name: string; symbol: string}
    Treasury: ReleaseContract
    Gateway: ReleaseContract
    StakingVault: ReleaseContract
    YieldDistributor: ReleaseContract
    // Post-launch periphery, included once deployed
    YieldManager?: ReleaseContract
  }
  // Price feeds deployed from this repo for the instance's collateral, by deployment alias
  oracles?: Record<string, {address: string}>
  whitelistedTokens: Record<string, ReleaseToken>
  governance: {owner: string}
}
