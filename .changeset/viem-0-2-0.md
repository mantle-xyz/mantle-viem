---
"@mantleio/viem": minor
---

Aligned with viem 2.58.8 and added the Mantle Hoodi testnet.

- Added standalone ETH, MNT and ERC20 deposit and withdrawal initiation actions, all eight bridge gas estimators, and their parameter, return and error types to `@mantleio/viem` and `@mantleio/viem/actions`. The root package also exports `Withdrawal` and the six asset-specific request types.
- Added `estimateInitiateERC20WithdrawalGas` to `publicActionsL2()` to match the ETH and MNT gas estimators. The previous name, `estimateInitiateERC20Withdrawal`, remains available as a deprecated alias with the same arguments and return value.
- `getWithdrawalStatus` accepts an optional `logIndex` (default `0`), as in viem's OP Stack action, to pick one withdrawal from a transaction that initiates several. It is the 0-based index among the receipt's `MessagePassed` events. A negative, non-integer or out-of-range `logIndex` throws the new `InvalidWithdrawalLogIndexError` before any L1 request. The `withdrawal` fallback for migrated (pre-Tectonic) withdrawals applies only to receipts without `MessagePassed` events and only with `logIndex` `0`.
- Transaction receipts on Mantle chains now convert `depositNonce` (bigint) and `depositReceiptVersion` (number) like viem's OP Stack formatter, and Mantle's fee fields `l1BaseFeeScalar`, `l1BlobBaseFee`, `operatorFeeConstant`, `tokenRatio` (bigint) and `l1BlobBaseFeeScalar`, `operatorFeeScalar`, `daFootprintGasScalar` (number). Each is present only when the node returns it, and `"0x0"` stays zero. These fields were previously passed through as hex strings.
- Added the `mantleHoodiTestnet` chain (chain ID 50002), which settles on Ethereum Hoodi (560048). It does not depend on viem's `hoodi` chain, so it also works with viem versions that do not export it.
- `mantle`, `mantleSepoliaTestnet` and `mantleHoodiTestnet` set `blockTime: 2_000`, Mantle's 2 s block time. With viem 2.31.0 or later, clients created with these chains poll and cache block numbers every 1 s instead of 4 s by default; pass `pollingInterval` and `cacheTime` to choose other values.
- The `viem` peer dependency range is now `>=2.19.0 <3`. Chain declarations reference only public viem types, so strict TypeScript consumers no longer see `viem/_types` paths, and chain IDs, contract addresses and formatters keep their exact types.
