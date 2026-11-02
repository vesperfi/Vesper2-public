// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test, console} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {PeggedToken} from "src/PeggedToken.sol";
import {Gateway} from "src/Gateway.sol";
import {Treasury} from "src/Treasury.sol";
import {deployTreasury} from "test/helpers/Deploy.sol";
import {MockERC20} from "test/mocks/MockERC20.sol";
import {MockChainlinkOracle} from "test/mocks/MockChainlinkOracle.sol";
import {MockYieldVaultRealistic} from "test/mocks/MockYieldVaultRealistic.sol";

/// @notice Drives random mint / redeem / yield / price-tick / harvest sequences against the full system.
contract TreasurySolvencyHandler is Test {
    Gateway public gateway;
    Treasury public treasury;
    PeggedToken public VesperUSD;
    MockERC20 public collateral;
    MockYieldVaultRealistic public vault;
    MockChainlinkOracle public oracle;

    address[] public actors;
    address public yieldSink = makeAddr("yieldSink");
    address internal currentActor;

    uint256 public ghost_minted;
    uint256 public ghost_redeemed;
    uint256 public ghost_yield;
    uint256 public ghost_harvested;
    uint256 public ghost_priceTicks;

    modifier useActor(uint256 seed) {
        currentActor = actors[bound(seed, 0, actors.length - 1)];
        _;
    }

    constructor(
        Gateway gateway_,
        Treasury treasury_,
        PeggedToken VesperUSD_,
        MockERC20 collateral_,
        MockYieldVaultRealistic vault_,
        MockChainlinkOracle oracle_,
        address[] memory actors_
    ) {
        gateway = gateway_;
        treasury = treasury_;
        VesperUSD = VesperUSD_;
        collateral = collateral_;
        vault = vault_;
        oracle = oracle_;
        actors = actors_;
    }

    function userMint(uint256 seed, uint256 amount) external useActor(seed) {
        amount = bound(amount, 1e12, 1_000_000e18);
        deal(address(collateral), currentActor, amount);
        vm.startPrank(currentActor);
        collateral.approve(address(gateway), amount);
        gateway.deposit(address(collateral), amount, 0, currentActor);
        vm.stopPrank();
        ghost_minted += amount;
    }

    /// @dev Book value: idle balance plus the value of the vault shares
    function holdings() public view returns (uint256) {
        return collateral.balanceOf(address(treasury)) + vault.convertToAssets(vault.balanceOf(address(treasury)));
    }

    function userRedeem(uint256 seed, uint256 amount) external useActor(seed) {
        uint256 _bal = VesperUSD.balanceOf(currentActor);
        if (_bal == 0) return;
        amount = bound(amount, 1, _bal);
        vm.prank(currentActor);
        gateway.redeem(address(collateral), amount, 0, currentActor);
        ghost_redeemed += amount;
    }

    function vaultYield(uint256 amount) external {
        if (vault.totalShares() == 0) return;
        amount = bound(amount, 1, 100_000e18);
        deal(address(collateral), address(this), amount);
        collateral.approve(address(vault), amount);
        vault.simulateYield(amount);
        ghost_yield += amount;
    }

    // Moves the oracle anywhere inside the Treasury's default 1% priceTolerance
    function priceTick(uint256 price) external {
        price = bound(price, 0.99e8, 1.01e8);
        oracle.updatePrice(int256(price));
        ghost_priceTicks++;
    }

    // Re-mints the harvested collateral through the Gateway, as YieldManager does
    function harvest() external {
        uint256 _harvested = treasury.harvest(address(collateral), address(this));
        if (_harvested == 0) return;
        collateral.approve(address(gateway), _harvested);
        gateway.deposit(address(collateral), _harvested, 0, yieldSink);
        ghost_harvested += _harvested;
    }
}

contract TreasurySolvencyInvariantTest is Test {
    Gateway gateway;
    Treasury treasury;
    PeggedToken VesperUSD;
    MockERC20 collateral;
    MockChainlinkOracle oracle;
    MockYieldVaultRealistic vault;
    TreasurySolvencyHandler handler;

    address owner = address(this);
    address[] actors;

    function setUp() public {
        collateral = new MockERC20();
        collateral.setDecimals(18); // match PeggedToken so par math is exact
        oracle = new MockChainlinkOracle(1e8);
        vault = new MockYieldVaultRealistic(address(collateral));

        VesperUSD = new PeggedToken("VesperUSD", "VesperUSD", owner);
        treasury = deployTreasury(address(VesperUSD), owner);
        VesperUSD.updateTreasury(address(treasury));
        // The tests act as keeper and maintainer
        treasury.grantRole(treasury.KEEPER_ROLE(), address(this));
        treasury.grantRole(treasury.MAINTAINER_ROLE(), address(this));

        Gateway impl = new Gateway();
        bytes memory initData =
            abi.encodeWithSelector(Gateway.initialize.selector, address(VesperUSD), type(uint256).max, 7 days);
        gateway = Gateway(address(new ERC1967Proxy(address(impl), initData)));
        VesperUSD.updateGateway(address(gateway));

        gateway.setWithdrawalDelayEnabled(false); // instant redeem path in the handler
        treasury.addToWhitelist(address(collateral), address(vault), address(oracle), 1 days);

        for (uint256 i; i < 4; i++) {
            actors.push(makeAddr(string.concat("actor", vm.toString(i))));
        }

        handler = new TreasurySolvencyHandler(gateway, treasury, VesperUSD, collateral, vault, oracle, actors);

        // Gateway role checks resolve against Treasury.hasRole; UMM covers harvest.
        treasury.grantRole(treasury.UMM_ROLE(), address(handler));

        targetContract(address(handler));
        excludeContract(address(gateway));
        excludeContract(address(treasury));
        excludeContract(address(VesperUSD));
        excludeContract(address(vault));
        excludeContract(address(collateral));
        excludeContract(address(oracle));
    }

    /// @notice Backing at par never falls below the supply.
    /// @dev Valued at par because a below-par tick legitimately marks reserve() down; the collateral
    ///      has 18 decimals, so its token count is its par value.
    function invariant_collateralization() public view {
        uint256 _backedSupply = VesperUSD.totalSupply();
        assertGe(handler.holdings(), _backedSupply, "par backing below backed supply");

        // At or above par reserve() takes the capped path, so it must still cover the backed supply
        (uint256 _price, uint256 _unitPrice) = treasury.getPrice(address(collateral));
        if (_price >= _unitPrice) assertGe(treasury.reserve(), _backedSupply, "reserve below backed supply");
    }

    function invariant_callSummary() public view {
        console.log("minted:   ", handler.ghost_minted());
        console.log("redeemed: ", handler.ghost_redeemed());
        console.log("yield:    ", handler.ghost_yield());
        console.log("harvested:", handler.ghost_harvested());
        console.log("priceTicks:", handler.ghost_priceTicks());
        console.log("reserve:  ", treasury.reserve());
        console.log("supply:   ", VesperUSD.totalSupply());
    }
}
