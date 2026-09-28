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
 *         the live state through the proxy, upgrading, and comparing.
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
        uint256[] pegBands;
        uint256[] mintFees;
        uint256[] redeemFees;
        uint256[] previewDeposits;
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

        string[3] memory removed = ["amoMintLimit()", "maxAmoMint()", "UMM_ROLE()"];
        for (uint256 i; i < removed.length; ++i) {
            (bool success,) = USD_GATEWAY.staticcall(abi.encodeWithSignature(removed[i]));
            assertFalse(success, string.concat(removed[i], " should no longer exist"));
        }
    }

    /**
     * @dev `amoSupply()` is deliberately NOT removed. The live Treasury and YieldManager are not
     *      upgradeable and both call it to compute backed supply, so deleting it would brick
     *      `Treasury.harvest` and `YieldManager.harvestable` on both stacks. It must survive the
     *      upgrade and answer 0.
     */
    function test_upgrade_keepsAmoSupplyShim() public {
        _upgrade(USD_GATEWAY, USD_PROXY_ADMIN);
        _upgrade(ETH_GATEWAY, ETH_PROXY_ADMIN);

        for (uint256 i; i < 2; ++i) {
            address gateway = i == 0 ? USD_GATEWAY : ETH_GATEWAY;
            (bool success, bytes memory ret) = gateway.staticcall(abi.encodeWithSignature("amoSupply()"));
            assertTrue(success, "amoSupply() must still answer");
            assertEq(abi.decode(ret, (uint256)), 0, "amoSupply() must be 0");
        }
    }

    /**
     * @dev The point of the shim: the already-deployed, non-upgradeable YieldManager reaches
     *      `gateway().amoSupply()` inside `harvestable()`. If the upgraded Gateway stopped serving
     *      that selector this reverts, which is the exact failure the shim exists to prevent.
     */
    function test_upgrade_liveYieldManagerStillReadsHarvestable() public {
        for (uint256 i; i < 2; ++i) {
            address gateway = i == 0 ? USD_GATEWAY : ETH_GATEWAY;
            address proxyAdmin = i == 0 ? USD_PROXY_ADMIN : ETH_PROXY_ADMIN;
            address yieldManager = i == 0 ? USD_YIELD_MANAGER : ETH_YIELD_MANAGER;

            (bool okBefore, bytes memory before) = yieldManager.staticcall(abi.encodeWithSignature("harvestable()"));
            assertTrue(okBefore, "harvestable() should work before the upgrade");

            _upgrade(gateway, proxyAdmin);

            (bool okAfter, bytes memory afterRet) = yieldManager.staticcall(abi.encodeWithSignature("harvestable()"));
            assertTrue(okAfter, "harvestable() must still work after the upgrade");
            assertEq(
                abi.decode(afterRet, (uint256)),
                abi.decode(before, (uint256)),
                "harvestable() must not move: amoSupply was already 0"
            );
        }
    }

    /**
     * @dev Same argument for the Treasury: `harvest` reaches `_excessTokens`, which calls
     *      `IGateway(...).amoSupply()`. Probed through the KEEPER-gated entry point so the real
     *      call path is exercised, not a view that happens to touch the same code.
     */
    function test_upgrade_liveTreasuryHarvestStillReachable() public {
        Gateway gateway = Gateway(USD_GATEWAY);
        ITreasury treasury = ITreasury(gateway.treasury());
        address token = treasury.whitelistedTokens()[0];

        _upgrade(USD_GATEWAY, USD_PROXY_ADMIN);

        // `harvest` is UMM_ROLE, which only the YieldManager holds
        vm.prank(USD_YIELD_MANAGER);
        Treasury(address(treasury)).harvest(token, USD_YIELD_MANAGER);
    }

    /// @dev A deposit must still mint against the live reserve after the upgrade
    function test_upgrade_depositStillWorks() public {
        Gateway gateway = Gateway(USD_GATEWAY);
        address[] memory tokens = ITreasury(gateway.treasury()).whitelistedTokens();
        address token = tokens[0];

        _upgrade(USD_GATEWAY, USD_PROXY_ADMIN);

        uint256 amountIn = 1000 * 10 ** IERC20Decimals(token).decimals();
        address user = makeAddr("user");
        deal(token, user, amountIn);

        vm.startPrank(user);
        IERC20(token).approve(USD_GATEWAY, amountIn);
        uint256 expected = gateway.previewDeposit(token, amountIn);
        uint256 minted = gateway.deposit(token, amountIn, expected, user);
        vm.stopPrank();

        assertEq(minted, expected, "deposit should mint the previewed amount");
        assertEq(IERC20(gateway.PEGGED_TOKEN()).balanceOf(user), minted, "user should hold the minted supply");
    }

    function _assertUpgradePreservesState(address gateway_, address proxyAdmin_) private {
        // Live fees, peg bands and whitelists are all still zero/empty, which would make a layout
        // comparison pass no matter where the mapping and set fields moved to. Seed them first.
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
            assertEq(before.pegBands[i], 33, "seed: pegBand");
            assertEq(before.mintFees[i], 11, "seed: mintFee");
            assertEq(before.redeemFees[i], 22, "seed: redeemFee");
            assertEq(afterUpgrade.pegBands[i], before.pegBands[i], "pegBand");
            assertEq(afterUpgrade.mintFees[i], before.mintFees[i], "mintFee");
            assertEq(afterUpgrade.redeemFees[i], before.redeemFees[i], "redeemFee");
            assertEq(afterUpgrade.previewDeposits[i], before.previewDeposits[i], "previewDeposit");
        }

        // amoSupply was 0 on both instances, so the mint headroom must not move either
        assertEq(afterUpgrade.maxMint, before.maxMint, "maxMint");
    }

    /// @dev Write to every field that sits after the removed AMO slots: the packed bool, the
    ///      EnumerableSet and the four per-token mappings all derive their slot from the field
    ///      offset, so a shift would show up as lost state rather than as a moved raw slot.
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

        vm.startPrank(treasury.defaultAdmin());
        for (uint256 i; i < tokens.length; ++i) {
            gateway.updatePegBand(tokens[i], 33);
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
        state.pegBands = new uint256[](len);
        state.mintFees = new uint256[](len);
        state.redeemFees = new uint256[](len);
        state.previewDeposits = new uint256[](len);
        for (uint256 i; i < len; ++i) {
            address token = state.tokens[i];
            state.pegBands[i] = gateway.pegBand(token);
            state.mintFees[i] = gateway.mintFee(token);
            state.redeemFees[i] = gateway.redeemFee(token);
            state.previewDeposits[i] = gateway.previewDeposit(token, 10 ** IERC20Decimals(token).decimals());
        }
    }

    function _upgrade(address gateway_, address proxyAdmin_) private {
        Gateway newImplementation = new Gateway();
        address owner = ProxyAdmin(proxyAdmin_).owner();

        vm.prank(owner);
        ProxyAdmin(proxyAdmin_).upgradeAndCall(ITransparentUpgradeableProxy(gateway_), address(newImplementation), "");
    }
}

interface IERC20Decimals {
    function decimals() external view returns (uint8);
}
