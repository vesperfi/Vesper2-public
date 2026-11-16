// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC4626} from "@openzeppelin/contracts/interfaces/IERC4626.sol";

/**
 * @title IStakingVault
 * @notice Interface for the staking vault
 */
interface IStakingVault is IERC4626 {
    /// @notice Cooldown request details
    struct CooldownRequest {
        address owner;
        uint256 assets;
        uint256 claimableAt;
    }

    /// @notice Cancel a pending withdrawal request
    /// @dev Only the request owner can cancel. Reverts if the request would re-mint zero shares; claim it after
    ///      cooldown instead.
    /// @param requestId_ The ID of the request to cancel
    /// @return shares The amount of shares returned to owner
    function cancelWithdraw(uint256 requestId_) external returns (uint256 shares);

    /// @notice Claim a matured withdrawal request
    /// @param requestId_ The ID of the request to claim
    /// @param receiver_ The address to receive the assets
    /// @return assets The amount of assets claimed
    function claimWithdraw(uint256 requestId_, address receiver_) external returns (uint256 assets);

    /// @notice Claim multiple matured withdrawal requests
    /// @param requestIds_ The IDs of the requests to claim
    /// @param receiver_ The address to receive the assets
    /// @return totalAssets The total amount of assets claimed
    function claimWithdrawBatch(uint256[] calldata requestIds_, address receiver_)
        external
        returns (uint256 totalAssets);

    /// @notice Get the cooldown duration
    /// @return The cooldown duration in seconds
    function cooldownDuration() external view returns (uint256);

    /// @notice Check if cooldown is enabled
    /// @return True if cooldown is enabled
    function cooldownEnabled() external view returns (bool);

    /// @notice Get the address that receives withdraw fees
    /// @return The fee collector address (address(0) disables the fee-bypass path)
    function feeCollector() external view returns (address);

    /// @notice Get all active request IDs for an account
    /// @param account_ The account to query
    /// @return requestIds Array of active request IDs
    function getActiveRequestIds(address account_) external view returns (uint256[] memory requestIds);

    /// @notice Get all claimable requests for an account
    /// @param account_ The account to query
    /// @return requestIds Array of claimable request IDs
    /// @return assets Array of asset amounts for each request
    function getClaimableRequests(address account_)
        external
        view
        returns (uint256[] memory requestIds, uint256[] memory assets);

    /// @notice Get all pending (not yet matured) requests for an account
    /// @param account_ The account to query
    /// @return requestIds Array of pending request IDs
    /// @return assets Array of asset amounts for each request
    /// @return claimableAt Array of claimable timestamps for each request
    function getPendingRequests(address account_)
        external
        view
        returns (uint256[] memory requestIds, uint256[] memory assets, uint256[] memory claimableAt);

    /// @notice Get details of a specific cooldown request
    /// @param requestId_ The ID of the request
    /// @return request The cooldown request details
    function getRequestDetails(uint256 requestId_) external view returns (CooldownRequest memory request);

    /// @notice Check if an address is whitelisted for instant withdraw
    /// @param account_ The address to check
    /// @return True if whitelisted
    function instantWithdrawWhitelist(address account_) external view returns (bool);

    /// @notice Get the next global request ID
    /// @return The next request ID that will be assigned
    function nextRequestId() external view returns (uint256);

    /// @notice Preview redeemWithFee
    /// @param shares_ The shares the caller plans to redeem
    /// @param owner_ The shares owner whose status determines whether the fee applies
    /// @return assets The net assets the receiver would actually get
    /// @return fee The fee that would be routed to the collector (in the underlying asset)
    function previewRedeemWithFee(uint256 shares_, address owner_) external view returns (uint256 assets, uint256 fee);

    /// @notice Preview withdrawWithFee
    /// @dev `assets_` is the NET amount delivered to the receiver; `shares` covers
    ///      the grossed-up amount (assets_ + fee).
    /// @param assets_ The net assets the caller plans to deliver to the receiver
    /// @param owner_ The shares owner whose status determines whether the fee applies
    /// @return shares The shares that would be burned from the owner
    /// @return fee The fee that would be routed to the collector (in the underlying asset)
    function previewWithdrawWithFee(uint256 assets_, address owner_) external view returns (uint256 shares, uint256 fee);

    /// @notice Redeem shares paying the withdraw fee to bypass cooldown
    /// @param shares_ The amount of shares to redeem
    /// @param receiver_ The address to receive the assets
    /// @param owner_ The owner of the shares
    /// @return assets The amount of assets sent to the receiver (net of fee, if any)
    function redeemWithFee(uint256 shares_, address receiver_, address owner_) external returns (uint256 assets);

    /// @notice Request a redemption with cooldown (specify shares to burn)
    /// @param shares_ The amount of shares to redeem
    /// @param owner_ The owner of the shares (requires allowance if not msg.sender)
    /// @return requestId The globally unique ID of the cooldown request
    /// @return assets The amount of assets that will be claimable
    function requestRedeem(uint256 shares_, address owner_) external returns (uint256 requestId, uint256 assets);

    /// @notice Request a withdrawal with cooldown (specify assets to receive)
    /// @param assets_ The amount of assets to withdraw
    /// @param owner_ The owner of the shares (requires allowance if not msg.sender)
    /// @return requestId The globally unique ID of the cooldown request
    /// @return shares The amount of shares that were burned
    function requestWithdraw(uint256 assets_, address owner_) external returns (uint256 requestId, uint256 shares);

    /// @notice Get total assets currently in cooldown
    /// @return The total assets in cooldown
    function totalAssetsInCooldown() external view returns (uint256);

    /// @notice Update cooldown duration
    /// @param duration_ The new cooldown duration in seconds
    function updateCooldownDuration(uint256 duration_) external;

    /// @notice Update cooldown enabled status
    /// @param enabled_ The new cooldown enabled status
    function updateCooldownEnabled(bool enabled_) external;

    /// @notice Update the address that receives withdraw fees
    /// @param collector_ The new fee collector address
    function updateFeeCollector(address collector_) external;

    /// @notice Update instant withdraw whitelist status for an account
    /// @param account_ The account to update
    /// @param status_ The new whitelist status
    function updateInstantWithdrawWhitelist(address account_, bool status_) external;

    /// @notice Update the vault rewards contract address
    /// @param vaultRewards_ The new vault rewards address
    function updateVaultRewards(address vaultRewards_) external;

    /// @notice Update the withdraw fee charged when bypassing the cooldown
    /// @param fee_ The new withdraw fee in basis points
    function updateWithdrawFee(uint256 fee_) external;

    /// @notice Set the yield distributor address, once
    /// @dev Reverts if a distributor is already set or `distributor_` is zero
    /// @param distributor_ The yield distributor address
    function updateYieldDistributor(address distributor_) external;

    /// @notice Get the vault rewards contract address
    /// @return The vault rewards address
    function vaultRewards() external view returns (address);

    /// @notice Get the withdraw fee charged when bypassing the cooldown
    /// @return The withdraw fee in basis points
    function withdrawFee() external view returns (uint256);

    /// @notice Withdraw assets paying the withdraw fee to bypass cooldown
    /// @param assets_ The net assets to withdraw (receiver gets exactly `assets_`)
    /// @param receiver_ The address to receive the assets
    /// @param owner_ The owner of the shares
    /// @return shares The amount of vault shares burned, covering the gross amount (`assets_` plus the fee)
    function withdrawWithFee(uint256 assets_, address receiver_, address owner_) external returns (uint256 shares);

    /// @notice Get the yield distributor address
    /// @return The yield distributor address
    function yieldDistributor() external view returns (address);
}
