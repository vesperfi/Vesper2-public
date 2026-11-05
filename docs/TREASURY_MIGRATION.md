# Migrating a Treasury

The tooling needs Node 22 or later (`nvm use`).

The live Treasuries are not behind a proxy, so moving to the upgradeable Treasury means deploying one and handing
the collateral over. `vesper-usd/09_migrate_treasury.ts`, `vesper-eth/09_migrate_treasury.ts` and
`vesper-btc/10_vesperbtc_migrate_treasury.ts` do this, and only when asked to with `MIGRATE_TREASURY=true`, so a
routine deploy never starts a migration. The helper is `deploy/helpers/treasury-migration.ts`. Once a Treasury is
behind a proxy, the script has nothing to migrate: code changes ship as upgrades, like the Gateway's
([UPGRADES.md](UPGRADES.md)).

1. **Dry run on a fork.** Fork with anvil (`--gas-limit 16777216 --base-fee 0 --chain-id 1`: mainnet caps a tx at
   2^24 gas, and the fork's base fee outruns the deploy's fee estimate), copy `deployments/ethereum` to
   `deployments/localhost`, `export DEPLOYER=<deployer address>`, run `npx hardhat impersonate-deployer --network
localhost`, and run step 2 with `--network localhost`. `MultisigTxs` rehearses the batch, Gateway upgrade included,
   through the real Safe on the fork. Then re-run without the flag to verify (step 4), and run the Foundry flow tests
   against the node with
   `ETHEREUM_FORK_NODE_URL=http://127.0.0.1:8545 ETHEREUM_FORK_BLOCK_NUMBER=0 forge test --match-contract
LiveForkTest`: they use the Treasury each token points at, so they exercise the new one.

2. **Build the batch**. First make sure the Safe has no pending proposal (its queue in the Safe UI) and that
   `npx hardhat safe:list --network ethereum` shows no staged files. A pending proposal that changes the live
   Treasury would execute first and leave the copy stale, and a staged file left over from an aborted run could be
   proposed later on its own. Run only the migration tags:

   ```bash
   MIGRATE_TREASURY=true npx hardhat deploy --network ethereum \
     --tags MigrateVesperUSDTreasury,MigrateVesperETHTreasury,MultisigTxs
   ```

   Before deploying anything, the script checks that the Safe is the live Treasury's admin, the token's owner, the
   owner of the Gateway's ProxyAdmin, the YieldDistributor's admin and the owner or a maintainer of every gated yield
   vault, that no admin transfer or delay change is pending on the live Treasury, that the compiled Gateway's storage
   layout is compatible with the live one, and that this run has not already staged a call to the live Treasury (it
   would run before the copy and not be in it). The deployer then deploys a Treasury proxy initialized with the live
   Treasury's admin, whose ProxyAdmin that admin owns; `initialize` grants no other role, so nothing can change the new
   Treasury before the batch. The live Treasury's record is kept as `<alias>_Previous`. When the compiled YieldManager
   differs from the live one, the deployer deploys that too (it is not upgradeable), keeping the live record as
   `<alias>YieldManager_Previous`.

   Everything else is a Safe call, read from the live Treasury and printed as a numbered list:
   - whitelist the new Treasury on each yield vault
   - add each collateral with its live vault, oracle and stale period
   - grant every live role holder (found from `RoleGranted` events, kept only if `hasRole`)
   - copy the price tolerance, swapper and pause flags, granting the Safe a role for the batch only when it needs one
     it does not hold
   - copy each token's peg band from the live Gateway (`updatePegBand`, after the price tolerance). A live band other
     than 0 that is not below the tolerance, which the Gateway ignores, fails the build: lower it on the Gateway first
   - revoke anything the live Treasury does not have
   - `updateTreasury`, then `migrate`
   - remove the old Treasury from each yield vault's whitelist (shares move by plain transfer, so `migrate` does not
     need it)
   - upgrade the Gateway to this repo's implementation, which the deployer deploys last: the new Gateway prices
     through the Treasury's peg band, so it goes live together with the Treasury that has one
   - when the YieldManager was redeployed, move the live one's roles to it: its Treasury roles (`UMM_ROLE`) on the new
     Treasury and `DISTRIBUTOR_ROLE` on the YieldDistributor. The live YieldManager reads `amoSupply()` from the
     Gateway, which the upgraded Gateway no longer serves

   The calls are staged with `@bloq/safe-ops` exactly as built (never trimmed against pending proposals) and
   proposed by `99_multisig_txs`, as in [UPGRADES.md](UPGRADES.md). The batch is also recorded on `<alias>_Previous`.
   **Execute it as one Safe transaction.** Between `updateTreasury` and `migrate` the token points at a Treasury
   without collateral, and `migrate` reverts until `updateTreasury` has run. The Gateway deploy scripts skip the
   upgrade until the migration has executed, so a routine run cannot stage it a second time while the batch is pending.

3. **While it is pending**, routine deploys leave `updateTreasury`, the whitelist and the YieldManager scripts alone.
   The migration script rebuilds the batch from live state and **fails if it no longer matches the recorded one**: a
   role revoked or a token paused after the build would be undone by executing it. Run it right before executing:

   ```bash
   npx hardhat deploy --network ethereum --tags MigrateVesperUSDTreasury,MigrateVesperETHTreasury
   ```

   If it fails, reject the proposal and execute the rejection, so it is no longer pending, then run step 2 again,
   which rebuilds the batch for the same new Treasury. If `99_multisig_txs` reports the new file as partial, it was
   not proposed: discard it with `safe:discard` and re-run once the old proposal is gone. A
   started admin transfer or admin delay change on the live Treasury cannot be copied, so the script refuses until
   it is completed or cancelled. `create-release` and `upgrade-snapshot` read the Treasury the token points at;
   `create-release` refuses until the batch has executed.

   The check only sees what has executed. Before executing, make sure no Safe tx queued ahead of the batch changes
   the live Treasury, and do not migrate during an incident: the batch would undo a change it does not know about.
   A keeper action after the check is caught by step 4, which is why it follows the execution right away.

   A Treasury code change made while the batch is pending ships as an ordinary upgrade of the new proxy. Ship it
   before the batch executes: the proxy holds no collateral yet, and the batch's `addToWhitelist` runs the new code.
   After the migration, a new `TokenConfig` field reads 0 for every token already whitelisted (a `depositCap` of 0
   blocks every deposit), so an upgrade that adds one must queue its setter calls in the same Safe batch. The check
   also fails if the Gateway or YieldManager code changed since the build: the staged upgrade and role moves point at
   the contracts deployed then, so the batch is rebuilt.

4. **Right after the Safe executes**, re-run the deploy without the flag. The migration script finds the block
   `migrate` executed in and compares both Treasuries at that block: collateral list and order, configs, flags,
   tolerance, swapper, admin, admin delay, every role's holders, and each peg band against the old Gateway's, read
   at the block before since the batch upgraded the Gateway. It checks that the old Treasury held no collateral or
   vault shares right after `migrate` (transfers sent to it later in the block do not count) and that each vault
   whitelisted the new Treasury, then, read now since they follow `migrate` in the batch, that the vaults no longer
   whitelist the old one, that the Gateway runs the implementation the batch carried and, when the batch moved the
   YieldManager's roles, that the new YieldManager holds them (the role copy is compared with that move applied) and
   the old one does not. It fails listing every difference. On success it deletes `<alias>_Previous` and
   `<alias>YieldManager_Previous`. Then:
   - commit the artifacts (git keeps the deleted `_Previous` records)
   - update the Treasury addresses (now proxies) in `test/helpers/Address.ethereum.sol`
   - repoint keeper bots and monitoring at the new Treasury, and at the new YieldManager when it was redeployed
   - set the deposit caps in a Safe batch of `Treasury.updateDepositCap(token, cap)` per token: the migration copies
     live state, so every token starts uncapped with net deposits at 0, and the migrated collateral is not counted
   - cut a release (major bump)

   If it reports a difference, the batch undid a change made on the old Treasury, typically a keeper pause right
   before execution: apply the change again on the new Treasury, whose role holders are the old one's. A change made
   on either Treasury later in the migration's own block also shows up as a difference, and stays one, since that
   block never changes. Once every reported difference is explained or applied again, delete
   `<alias>_Previous.json` by hand and commit.

5. **To abandon a pending migration** (never executed), copy `<alias>_Previous.json` back over `<alias>.json`,
   remove its `linkedData` field, and delete `<alias>_Previous.json`, `<alias>_Proxy.json` and
   `<alias>_ProxyAdmin.json`. Do the same with `<alias>YieldManager_Previous.json` over `<alias>YieldManager.json` if
   the run redeployed the YieldManager. Then reject the Safe proposal. The abandoned Treasury holds nothing and no
   roles but the Safe's admin, and the abandoned YieldManager holds no roles at all, so both can stay.

The YieldManager reads the Treasury from the token on every call, so it is redeployed only when its compiled code
differs from the live one; otherwise its `UMM_ROLE` is copied with the other role holders.
