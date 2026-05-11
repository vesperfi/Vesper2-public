// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {PeggedToken} from "src/PeggedToken.sol";

/// forge-lint: disable-next-item(erc20-unchecked-transfer)
contract PeggedTokenTest is Test {
    using SafeERC20 for IERC20;

    PeggedToken VesperUSD;

    address owner;
    address gateway = makeAddr("gateway");
    address treasury = makeAddr("treasury");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");

    function setUp() public {
        owner = address(this);

        VesperUSD = new PeggedToken("VesperUSD", "VesperUSD", owner);

        VesperUSD.updateTreasury(address(treasury));
        VesperUSD.updateGateway(gateway);
    }

    // --- Update gateway address ---

    function test_updateGateway_revertIfTreasuryIsNotSet() public {
        PeggedToken VesperUSD2 = new PeggedToken("VesperUSD", "VesperUSD", owner);

        vm.expectRevert(PeggedToken.TreasuryCanNotBeZero.selector);
        VesperUSD2.updateGateway(carol);
    }

    function test_updateGateway_revertIfNotOwner() public {
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSignature("OwnableUnauthorizedAccount(address)", bob));
        VesperUSD.updateGateway(carol);
    }

    function test_updateGateway_revertIfZeroAddress() public {
        vm.expectRevert(PeggedToken.AddressIsZero.selector);
        VesperUSD.updateGateway(address(0));
    }

    function test_updateGateway_success() public {
        address newGateway = carol;
        assertNotEq(VesperUSD.gateway(), newGateway);
        VesperUSD.updateGateway(newGateway);
        assertEq(VesperUSD.gateway(), newGateway, "Gateway update failed");
    }

    // --- Update treasury address ---

    function test_updateTreasury_revertIfNotOwner() public {
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSignature("OwnableUnauthorizedAccount(address)", bob));
        VesperUSD.updateTreasury(carol);
    }

    function test_updateTreasury_revertIfZeroAddress() public {
        vm.expectRevert(PeggedToken.AddressIsZero.selector);
        VesperUSD.updateTreasury(address(0));
    }

    function test_updateTreasury_success() public {
        address newTreasury = carol;
        assertNotEq(VesperUSD.treasury(), newTreasury);
        VesperUSD.updateTreasury(newTreasury);
        assertEq(VesperUSD.treasury(), newTreasury, "Treasury update failed");
    }

    // --- Mint PeggedToken ---

    function test_mint() public {
        uint256 peggedTokenBefore = VesperUSD.balanceOf(alice);
        assertEq(peggedTokenBefore, 0, "Incorrect PeggedToken balance before mint");

        uint256 mintAmount = 100e18;
        vm.prank(address(gateway));
        VesperUSD.mint(alice, mintAmount);
        uint256 peggedTokenAfter = VesperUSD.balanceOf(alice);
        assertEq(peggedTokenAfter, mintAmount, "Incorrect PeggedToken balance after mint");
    }

    function test_mint_revertIfNotGateway() public {
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSignature("CallerIsNotGateway(address)", bob));
        VesperUSD.mint(alice, 10000);
    }

    function test_mint_revertIfToBlacklisted() public {
        // Blacklist alice
        VesperUSD.addToBlacklist(alice);

        // Try to mint to alice
        vm.prank(gateway);
        vm.expectRevert(abi.encodeWithSignature("Blacklisted(address)", alice));
        VesperUSD.mint(alice, 100e18);
    }

    function test_burnFrom_byGateway() public {
        // Mint some PeggedToken
        uint256 mintAmount = 100e18;
        vm.prank(address(gateway));
        VesperUSD.mint(alice, mintAmount);
        assertEq(VesperUSD.balanceOf(alice), mintAmount, "Mint failed");

        // Gateway calling burn
        vm.prank(gateway);
        VesperUSD.burnFrom(alice, mintAmount);
        assertEq(VesperUSD.balanceOf(alice), 0, "PeggedToken balance should be zero");
    }

    // --- addToBlacklist ---

    function test_addToBlacklist_success() public {
        assertFalse(VesperUSD.isBlacklisted(alice));
        VesperUSD.addToBlacklist(alice);
        assertTrue(VesperUSD.isBlacklisted(alice));
    }

    function test_addToBlacklist_revertIfNotOwner() public {
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSignature("OwnableUnauthorizedAccount(address)", bob));
        VesperUSD.addToBlacklist(alice);
    }

    function test_addToBlacklist_revertIfZeroAddress() public {
        vm.expectRevert(PeggedToken.AddressIsZero.selector);
        VesperUSD.addToBlacklist(address(0));
    }

    function test_addToBlacklist_revertIfAlreadyBlacklisted() public {
        VesperUSD.addToBlacklist(alice);
        vm.expectRevert(abi.encodeWithSignature("AlreadyBlacklisted(address)", alice));
        VesperUSD.addToBlacklist(alice);
    }

    // --- removeFromBlacklist ---

    function test_removeFromBlacklist_success() public {
        VesperUSD.addToBlacklist(alice);
        assertTrue(VesperUSD.isBlacklisted(alice));
        VesperUSD.removeFromBlacklist(alice);
        assertFalse(VesperUSD.isBlacklisted(alice));
    }

    function test_removeFromBlacklist_revertIfNotOwner() public {
        VesperUSD.addToBlacklist(alice);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSignature("OwnableUnauthorizedAccount(address)", bob));
        VesperUSD.removeFromBlacklist(alice);
    }

    function test_removeFromBlacklist_revertIfNotBlacklisted() public {
        vm.expectRevert(abi.encodeWithSignature("NotBlacklisted(address)", alice));
        VesperUSD.removeFromBlacklist(alice);
    }

    // --- getBlacklistedAddresses ---

    function test_getBlacklistedAddresses() public {
        address[] memory blacklisted = VesperUSD.getBlacklistedAddresses();
        assertEq(blacklisted.length, 0);

        VesperUSD.addToBlacklist(alice);
        VesperUSD.addToBlacklist(bob);
        blacklisted = VesperUSD.getBlacklistedAddresses();
        assertEq(blacklisted.length, 2);
        assertTrue(blacklisted[0] == alice || blacklisted[1] == alice);
        assertTrue(blacklisted[0] == bob || blacklisted[1] == bob);

        VesperUSD.removeFromBlacklist(alice);
        blacklisted = VesperUSD.getBlacklistedAddresses();
        assertEq(blacklisted.length, 1);
        assertEq(blacklisted[0], bob);
    }

    // --- transfer ---

    function test_transfer() public {
        // Mint PeggedToken to alice
        vm.prank(gateway);
        VesperUSD.mint(alice, 100e18);

        // Transfer should work normally
        vm.prank(alice);
        VesperUSD.transfer(bob, 50e18);
        assertEq(VesperUSD.balanceOf(alice), 50e18);
        assertEq(VesperUSD.balanceOf(bob), 50e18);
    }

    function test_transfer_revertIfFromBlacklisted() public {
        // Mint PeggedToken to alice
        vm.prank(gateway);
        VesperUSD.mint(alice, 100e18);

        // Blacklist alice
        VesperUSD.addToBlacklist(alice);

        // Try to transfer from alice
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSignature("Blacklisted(address)", alice));
        VesperUSD.transfer(bob, 50e18);
    }

    function test_transfer_revertIfToBlacklisted() public {
        // Mint PeggedToken to alice
        vm.prank(gateway);
        VesperUSD.mint(alice, 100e18);

        // Blacklist bob
        VesperUSD.addToBlacklist(bob);

        // Try to transfer to bob
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSignature("Blacklisted(address)", bob));
        VesperUSD.transfer(bob, 50e18);
    }

    // --- transferFrom ---

    function test_transferFrom() public {
        // Mint PeggedToken to alice
        vm.prank(gateway);
        VesperUSD.mint(alice, 100e18);

        // Approve bob to spend alice's tokens
        vm.prank(alice);
        VesperUSD.approve(bob, 100e18);
        assertEq(VesperUSD.allowance(alice, bob), 100e18);

        // Bob transfers 40e18 from alice to carol
        vm.prank(bob);
        VesperUSD.transferFrom(alice, carol, 40e18);

        // Check balances and allowance
        assertEq(VesperUSD.balanceOf(alice), 60e18);
        assertEq(VesperUSD.balanceOf(carol), 40e18);
        assertEq(VesperUSD.allowance(alice, bob), 60e18);
    }

    function test_transferFrom_revertIfFromBlacklisted() public {
        // Mint PeggedToken to alice
        vm.prank(gateway);
        VesperUSD.mint(alice, 100e18);

        // Blacklist alice
        VesperUSD.addToBlacklist(alice);

        // Approve bob to spend alice's tokens
        vm.prank(alice);
        VesperUSD.approve(bob, 100e18);

        // Try to transferFrom alice
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSignature("Blacklisted(address)", alice));
        VesperUSD.transferFrom(alice, carol, 50e18);
    }

    function test_transferFrom_revertIfToBlacklisted() public {
        // Mint PeggedToken to alice
        vm.prank(gateway);
        VesperUSD.mint(alice, 100e18);

        // Blacklist carol
        VesperUSD.addToBlacklist(carol);

        // Approve bob to spend alice's tokens
        vm.prank(alice);
        VesperUSD.approve(bob, 100e18);

        // Try to transferFrom alice to carol
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSignature("Blacklisted(address)", carol));
        VesperUSD.transferFrom(alice, carol, 50e18);
    }
}
