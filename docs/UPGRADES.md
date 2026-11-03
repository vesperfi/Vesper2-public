# Upgrading Proxies

The tooling needs Node 22 or later (`nvm use`).

`Treasury`, `Gateway`, `StakingVault` and `YieldDistributor` are upgradeable. Each proxy sits behind its own OZ v5
`ProxyAdmin`, owned by the governance Safe. The USDv and ETHv stacks share one implementation per contract
(vesper-btc is not deployed on ethereum yet, so the tooling skips it). The live Treasuries were deployed before the
Treasury became upgradeable and are plain contracts: moving each onto a proxy is a one-time migration, see
[TREASURY_MIGRATION.md](TREASURY_MIGRATION.md). Until then the tooling skips them.

1. **Check storage compatibility** against the live implementations:

   ```bash
   npx hardhat validate-upgrades --network ethereum
   npx hardhat validate-upgrades --network ethereum --only VesperUSDYieldDistributor,VesperETHYieldDistributor
   ```

   This uses [`@bloq/upgrade-safety`](https://github.com/bloq/upgrade-safety): it finds the source of each live
   implementation by recompiling the solc inputs in `deployments/ethereum` and matching the bytecode on-chain, then
   runs OZ's upgrade safety and storage layout checks (including ERC-7201 namespaces, checked against the slot
   constants) against this repo's contracts. The deploy scripts run the same check before deploying a new
   implementation, and the `Upgrade Safety` workflow runs it on pull requests.

2. **Dry run on a fork**: deploys, rehearses the Safe batch through the real Safe on the fork, checks that only implementations changed, and reruns the
   flow tests against the upgraded node:

   ```bash
   ./scripts/test-upgrade-on-fork.sh                                              # every deploy script
   TAGS=UpgradeYieldDistributor,MultisigTxs ./scripts/test-upgrade-on-fork.sh     # only the YieldDistributors
   ```

   Without `TAGS` the vesper-btc scripts deploy that stack too, which the compare reports as unexpected. Pass the
   tags of the scripts being released, plus `MultisigTxs` so the Safe batch is rehearsed.

   The Foundry fork tests (`test/fork/Upgrade.fork.t.sol`) also run on their own:

   ```bash
   ETHEREUM_FORK_NODE_URL=<rpc> forge test --match-path test/fork/Upgrade.fork.t.sol
   ```

   A Treasury not migrated yet is migrated in-test first, as the migration batch would, since the Gateway prices
   through the Treasury's peg band. `UpgradeStateForkTest` compares every stored value (config, whitelists, roles,
   balances, cooldown requests) before and after an in-test upgrade in the same block, for all proxies and for the
   YieldDistributors alone, and `MigrationPriceForkTest` requires every deposit, mint, redeem and withdraw quote to
   survive the migration and the Gateway upgrade unchanged. `LiveForkTest`, `MigratedForkTest`, `UpgradedForkTest`
   and `UpgradedDistributorsForkTest` run the user, keeper and integrator flows on both stacks as deployed, after the
   migration alone, after the upgrade, and with only the YieldDistributors upgraded.

3. **Deploy** with the same tags, e.g.
   `npx hardhat deploy --network ethereum --tags UpgradeYieldDistributor,MultisigTxs`. The storage check runs before
   any implementation is deployed. Owner calls are staged with [`@bloq/safe-ops`](https://github.com/bloq/safe-ops)
   in `safe-batches/ethereum/<timestamp>-<safe>.json` and proposed as one Safe batch by `99_multisig_txs`, signed by
   the `deployer` account (an owner or proposer of the Safe; set `SAFE_API_KEY`). Calls already pending in the Safe
   queue are not staged again. If the proposal fails, the file is kept:

   ```bash
   npx hardhat safe:list --network ethereum      # what is staged, and what safe:propose would do with it
   npx hardhat safe:propose --network ethereum   # shows the plan and asks before proposing
   npx hardhat safe:discard --network ethereum --file <file>
   ```

4. **After the Safe executes** in block `B`, compare the block before it with block `B` and cut the release:

   ```bash
   npx hardhat upgrade-snapshot --network ethereum --block <B-1> --out before.json
   npx hardhat upgrade-snapshot --network ethereum --block <B> --compare before.json
   npx hardhat create-release --release <version> --notes "<what changed>" --network ethereum
   ```

   Comparing adjacent blocks keeps normal user and keeper activity out of the diff, so the compare can be strict: it
   fails if anything other than implementations changed. Anything else in block `B` shows up as an unexpected change
   and must be explained, including config calls bundled into the same Safe batch (e.g. role grants), which can be
   passed as `--allow <key globs>`. Values that move with prices or time (reserve, total assets, share price, pending
   yield) are listed for review. Reading past blocks needs an archive RPC.

   `create-release` writes `releases/<instance>/<network>-<version>.json` for each deployed instance and refuses
   to overwrite an existing version, or to run while an upgrade queued for the Safe is not live yet: manifests are
   immutable. An implementation upgrade is a patch bump.

   It also overwrites `releases/<instance>/<network>-latest.json` with the same content (never with an older
   version), so `git diff releases/` before committing, and the release PR, show exactly what changed since the
   previous release; `git log -p releases/vesper-usd/ethereum-latest.json` is the release history. The e2e tests
   default to it.

Roles and whitelist entries are not enumerable on-chain, so the snapshot and the fork tests also read a fixed list of
accounts known to hold them (`KNOWN_ACCOUNTS` in `tasks/upgrade-snapshot.ts`, `_knownAccounts()` in the fork test).
Add an account to both when it is granted a role or whitelisted.
