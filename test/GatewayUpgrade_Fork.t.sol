// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {ITransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {Gateway} from "../src/Gateway.sol";
import {Treasury} from "../src/Treasury.sol";
import {ITreasury} from "../src/interfaces/ITreasury.sol";

/**
 * @title Gateway AMO-removal upgrade, against the live mainnet deployments
 * @notice The Gateway is upgraded in place, so the AMO removal must leave every other field of the
 *         ERC-7201 namespaced struct exactly where it was. The two AMO slots are kept as
 *         deprecated placeholders for that reason; this test is what proves it, by snapshotting
 *         the live state through the proxy, upgrading, and comparing. The `amoSupply()` shim is
 *         gone too, which the live 1.0 Treasury and YieldManager still call: the last two tests
 *         pin that the upgrade must ship with the Treasury migration and a YieldManager redeploy.
 */
contract GatewayUpgradeForkTest is Test {
    // VesperUSD (USDv)
    address constant USD_GATEWAY = 0x9a1800B63d40a19539017a8C6F0D005F9c9F8A00;
    address constant USD_PROXY_ADMIN = 0x24d36Ea9040b791453B0d7DED5915A6bd8978581;
    address constant USD_YIELD_MANAGER = 0x72Ebd009b523B67D6f21D672354B726d551C2437;

    // VesperETH (ETHv)
    address constant ETH_GATEWAY = 0xE2976cf9749BE7b6ADdA6707d066ef1D2319A0b4;
    address constant ETH_PROXY_ADMIN = 0x31978bCE7f1dafF5c9C3C67477E91e8C5FdbD836;
    address constant ETH_YIELD_MANAGER = 0x320d5a1cE8f2C1BCF4875d59C3dc480201cb3E42;

    /// @dev keccak256(abi.encode(uint256(keccak256("vesper2.storage.gateway")) - 1)) & ~bytes32(uint256(0xff))
    bytes32 constant GATEWAY_STORAGE_LOCATION =
        keccak256(abi.encode(uint256(keccak256("vesper2.storage.gateway")) - 1)) & ~bytes32(uint256(0xff));

    /// @dev Slots covering every fixed-offset field of GatewayStorage, plus headroom
    uint256 constant SLOTS_TO_COMPARE = 16;

    struct GatewayState {
        bytes32[SLOTS_TO_COMPARE] slots;
        address peggedToken;
        address treasury;
        uint256 mintLimit;
        uint256 maxMint;
        bool withdrawalDelayEnabled;
        uint256 withdrawalDelay;
        address[] instantRedeemWhitelist;
        address[] tokens;
        uint256[] mintFees;
        uint256[] redeemFees;
    }

    function setUp() public {
        vm.createSelectFork("ethereum");
    }

    function test_upgrade_preservesUsdGatewayState() public {
        _assertUpgradePreservesState(USD_GATEWAY, USD_PROXY_ADMIN);
    }

    function test_upgrade_preservesEthGatewayState() public {
        _assertUpgradePreservesState(ETH_GATEWAY, ETH_PROXY_ADMIN);
    }

    function test_upgrade_removesAmoSelectors() public {
        _upgrade(USD_GATEWAY, USD_PROXY_ADMIN);

        string[4] memory removed = ["amoMintLimit()", "maxAmoMint()", "UMM_ROLE()", "amoSupply()"];
        for (uint256 i; i < removed.length; ++i) {
            (bool success,) = USD_GATEWAY.staticcall(abi.encodeWithSignature(removed[i]));
            assertFalse(success, string.concat(removed[i], " should no longer exist"));
        }
    }

    /**
     * @dev The live, non-upgradeable YieldManager reaches `gateway().amoSupply()` inside `harvestable()`, which
     *      the upgraded Gateway no longer serves. The rollout redeploys it without that call, so this pins the
     *      dependency: the Gateway upgrade on its own breaks the view on both stacks.
     */
    function test_upgrade_breaksLiveYieldManagerHarvestable() public {
        for (uint256 i; i < 2; ++i) {
            address gateway = i == 0 ? USD_GATEWAY : ETH_GATEWAY;
            address proxyAdmin = i == 0 ? USD_PROXY_ADMIN : ETH_PROXY_ADMIN;
            address yieldManager = i == 0 ? USD_YIELD_MANAGER : ETH_YIELD_MANAGER;

            (bool okBefore,) = yieldManager.staticcall(abi.encodeWithSignature("harvestable()"));
            assertTrue(okBefore, "harvestable() should work before the upgrade");

            _upgrade(gateway, proxyAdmin);

            (bool okAfter,) = yieldManager.staticcall(abi.encodeWithSignature("harvestable()"));
            assertFalse(okAfter, "harvestable() must revert until the YieldManager is redeployed");
        }
    }

    /**
     * @dev Same dependency on the live Treasury: its `_excessTokens` calls `IGateway(...).amoSupply()`, so a
     *      Gateway upgrade before the Treasury migration bricks `harvest`. That is why the upgrade rides the
     *      migration batch; the migrated path is covered by test/fork/Upgrade.fork.t.sol. Probed through the
     *      UMM-gated entry point so the real call path is exercised.
     */
    function test_upgrade_beforeMigration_bricksLiveTreasuryHarvest() public {
        Gateway gateway = Gateway(USD_GATEWAY);
        ITreasury treasury = ITreasury(gateway.treasury());
        address token = treasury.whitelistedTokens()[0];

        _upgrade(USD_GATEWAY, USD_PROXY_ADMIN);

        // `harvest` is UMM_ROLE, which only the YieldManager holds
        vm.prank(USD_YIELD_MANAGER);
        vm.expectRevert();
        Treasury(address(treasury)).harvest(token, USD_YIELD_MANAGER);
    }

    function _assertUpgradePreservesState(address gateway_, address proxyAdmin_) private {
        // Live fees and whitelists are all still zero/empty, which would make a layout comparison pass no matter
        // where the mapping and set fields moved to. Seed them first. Pricing after the upgrade needs the migrated
        // Treasury, so it is covered by test/fork/Upgrade.fork.t.sol, not here.
        _seedState(gateway_);

        GatewayState memory before = _snapshot(gateway_);

        _upgrade(gateway_, proxyAdmin_);

        GatewayState memory afterUpgrade = _snapshot(gateway_);

        // The raw namespaced slots are the layout proof: renaming the two AMO fields must not
        // move anything, and nothing may be written by the upgrade itself
        for (uint256 i; i < SLOTS_TO_COMPARE; ++i) {
            assertEq(afterUpgrade.slots[i], before.slots[i], "namespaced storage slot moved or changed");
        }
        assertEq(afterUpgrade.peggedToken, before.peggedToken, "peggedToken");
        assertEq(afterUpgrade.treasury, before.treasury, "treasury");
        assertEq(afterUpgrade.mintLimit, before.mintLimit, "mintLimit");
        assertEq(afterUpgrade.withdrawalDelayEnabled, before.withdrawalDelayEnabled, "withdrawalDelayEnabled");
        assertEq(afterUpgrade.withdrawalDelay, before.withdrawalDelay, "withdrawalDelay");
        assertEq(
            afterUpgrade.instantRedeemWhitelist.length,
            before.instantRedeemWhitelist.length,
            "instantRedeemWhitelist length"
        );
        for (uint256 i; i < before.instantRedeemWhitelist.length; ++i) {
            assertEq(
                afterUpgrade.instantRedeemWhitelist[i], before.instantRedeemWhitelist[i], "instantRedeemWhitelist entry"
            );
        }
        assertEq(before.instantRedeemWhitelist.length, 1, "seed: whitelist entry");
        assertTrue(before.withdrawalDelayEnabled, "seed: withdrawal delay flag");
        assertGt(before.tokens.length, 0, "seed: at least one collateral");
        for (uint256 i; i < before.tokens.length; ++i) {
            assertEq(before.mintFees[i], 11, "seed: mintFee");
            assertEq(before.redeemFees[i], 22, "seed: redeemFee");
            assertEq(afterUpgrade.mintFees[i], before.mintFees[i], "mintFee");
            assertEq(afterUpgrade.redeemFees[i], before.redeemFees[i], "redeemFee");
        }

        // amoSupply was 0 on both instances, so the mint headroom must not move either
        assertEq(afterUpgrade.maxMint, before.maxMint, "maxMint");
    }

    /// @dev Write to every settable field that sits after the removed AMO slots: the packed bool, the
    ///      EnumerableSet and the fee mappings all derive their slot from the field offset, so a shift
    ///      would show up as lost state rather than as a moved raw slot. The peg band mapping between
    ///      them has no setter any more; the raw slot comparison still covers its position.
    function _seedState(address gateway_) private {
        Gateway gateway = Gateway(gateway_);
        Treasury treasury = Treasury(gateway.treasury());

        vm.startPrank(treasury.defaultAdmin());
        treasury.grantRole(treasury.MAINTAINER_ROLE(), address(this));
        vm.stopPrank();

        address[] memory tokens = treasury.whitelistedTokens();
        vm.startPrank(address(this));
        gateway.setWithdrawalDelayEnabled(true);
        gateway.addToInstantRedeemWhitelist(makeAddr("instantRedeemer"));
        for (uint256 i; i < tokens.length; ++i) {
            gateway.updateMintFee(tokens[i], 11);
            gateway.updateRedeemFee(tokens[i], 22);
        }
        vm.stopPrank();
    }

    function _snapshot(address gateway_) private view returns (GatewayState memory state) {
        Gateway gateway = Gateway(gateway_);

        for (uint256 i; i < SLOTS_TO_COMPARE; ++i) {
            state.slots[i] = vm.load(gateway_, bytes32(uint256(GATEWAY_STORAGE_LOCATION) + i));
        }
        state.peggedToken = address(gateway.PEGGED_TOKEN());
        state.treasury = gateway.treasury();
        state.mintLimit = gateway.mintLimit();
        state.maxMint = gateway.maxMint();
        state.withdrawalDelayEnabled = gateway.withdrawalDelayEnabled();
        state.withdrawalDelay = gateway.withdrawalDelay();
        state.instantRedeemWhitelist = gateway.getInstantRedeemWhitelist();

        state.tokens = ITreasury(state.treasury).whitelistedTokens();
        uint256 len = state.tokens.length;
        state.mintFees = new uint256[](len);
        state.redeemFees = new uint256[](len);
        for (uint256 i; i < len; ++i) {
            address token = state.tokens[i];
            state.mintFees[i] = gateway.mintFee(token);
            state.redeemFees[i] = gateway.redeemFee(token);
        }
    }

    function _upgrade(address gateway_, address proxyAdmin_) private {
        Gateway newImplementation = new Gateway();
        address owner = ProxyAdmin(proxyAdmin_).owner();

        vm.prank(owner);
        ProxyAdmin(proxyAdmin_).upgradeAndCall(ITransparentUpgradeableProxy(gateway_), address(newImplementation), "");
    }
}
