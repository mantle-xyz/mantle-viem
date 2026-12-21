# mantle-viem

## 0.2.0

### Minor Changes

- 3000417: Aligned with viem 2.58.8 and added the Mantle Hoodi testnet.

  - Added standalone ETH, MNT and ERC20 deposit and withdrawal initiation actions, all eight bridge gas estimators, and their parameter, return and error types to `@mantleio/viem` and `@mantleio/viem/actions`. The root package also exports `Withdrawal` and the six asset-specific request types.
  - Added `estimateInitiateERC20WithdrawalGas` to `publicActionsL2()` to match the ETH and MNT gas estimators. The previous name, `estimateInitiateERC20Withdrawal`, remains available as a deprecated alias with the same arguments and return value.
  - `getWithdrawalStatus` accepts an optional `logIndex` (default `0`), as in viem's OP Stack action, to check the status of one withdrawal of a transaction that initiates several. It is the 0-based index among the receipt's `MessagePassed` events. A negative, non-integer or out-of-range `logIndex` throws the new `InvalidWithdrawalLogIndexError` before any L1 request. The `withdrawal` fallback for migrated (pre-Tectonic) withdrawals applies only to receipts without `MessagePassed` events and only with `logIndex` `0`. Only `getWithdrawalStatus` takes `logIndex`: as in viem, `waitToProve` still returns the receipt's first withdrawal.
  - Transaction receipts on Mantle chains now convert `depositNonce` (bigint) and `depositReceiptVersion` (number) like viem's OP Stack formatter, and Mantle's fee fields `l1BaseFeeScalar`, `l1BlobBaseFee`, `operatorFeeConstant`, `tokenRatio` (bigint) and `l1BlobBaseFeeScalar`, `operatorFeeScalar`, `daFootprintGasScalar` (number). Each is present only when the node returns it, and `"0x0"` stays zero. These fields were previously passed through as hex strings.
  - Added the `mantleHoodiTestnet` chain (chain ID 50002), which settles on Ethereum Hoodi (560048). It does not depend on viem's `hoodi` chain, so it also works with viem versions that do not export it.
  - `mantle`, `mantleSepoliaTestnet` and `mantleHoodiTestnet` set `blockTime: 2_000`, Mantle's 2 s block time. With viem 2.31.0 or later, clients created with these chains poll and cache block numbers every 1 s instead of 4 s by default; pass `pollingInterval` and `cacheTime` to choose other values.
  - The `viem` peer dependency range is now `>=2.19.0 <3`. Chain declarations reference only public viem types, so strict TypeScript consumers no longer see `viem/_types` paths, and chain IDs, contract addresses and formatters keep their exact types.
  - `getTimeToFinalize`, `waitToFinalize` and `getWithdrawalStatus` on Mantle's current portals now measure the finalization period against the latest L1 block's timestamp instead of the local clock, as viem's OP Stack actions now do. The portal accepts a finalization only once `block.timestamp` is past the deadline, which the local clock could reach first, so `finalizeWithdrawal` could revert right after `waitToFinalize` returned or the status became `ready-to-finalize`. `waitToFinalize` now checks again after each wait. Each check fetches the latest block alongside the existing contract reads; the returned `timestamp` is still a local-clock estimate.
  - On Portal v3 and later, `getWithdrawalStatus` now throws when reading the proof submitter fails, for example on a rate-limited RPC, instead of guessing the submitter and returning a wrong status. It still returns `finalized` for a finalized withdrawal, and falls back only when the portal reverts. Mantle's portals are on version 1.7.0, so the current networks do not take this path.
  - The transaction and block formatters no longer add `isSystemTx` and `mint` keys set to `undefined` to deposit transactions when the node omits those fields. Values the node returns are kept and converted as before.

## 0.1.2

### Patch Changes

- bc89e72: Fixed L2 output boundary estimates, portal version caching, and the published package entry points and types.

  - `getTimeToNextL2Output` and `getTimeToProve`: an L2 block equal to the latest output's block number is now reported as covered (`seconds: 0`), and a block exactly on a later output boundary no longer adds an extra interval. `waitForNextL2Output` and `waitToProve`, which wait for this estimate before polling, avoid the unnecessary initial delay for blocks the latest output already covers and the extra interval for blocks on a later output boundary; they still wait for the remaining estimate in the latter case.
  - `getPortalVersion`: the version cache is scoped per client, so two clients querying the same portal address no longer share a version or an RPC error.
  - The `@mantleio/viem/actions` and `@mantleio/viem/utils` entry points declared in `package.json` now exist. They re-export the same actions and utilities as the root entry point.
  - TypeScript projects using `moduleResolution: node16` or `nodenext` can now import the package from CommonJS files (previously TS1479). The `require` export condition now points to CommonJS-scoped declarations in `dist/types-cjs`; ESM, bundler and `node10` resolution use the same declarations as before.

## 0.1.1

### Patch Changes

- Republish to ship the compiled output omitted from 0.1.0's npm package. 0.1.0 shipped a stale `dist/` (built before the migrated-withdrawal / latest-output work), so `buildMigratedWithdrawal` was missing and `getL2Output`'s `strategy` parameter and the `l1CrossDomainMessenger` chain config were absent at runtime despite being documented. No source changes.

## 0.1.0

### Minor Changes

- 0ee1d42: Add `estimateTotalFee`, `estimateInitiateMNTWithdrawalFee`, `estimateInitiateETHWithdrawalFee`, and `estimateInitiateERC20WithdrawalFee` public L2 actions. These estimate the total fee (L1 data fee + L2 execution fee + operator fee) of a transaction / withdrawal initiation via Mantle's `eth_estimateTotalFee` RPC method.
- f868023: `getL2Output` now defaults to the **latest** committed output that covers a block, via a new `strategy: 'latest' | 'earliest'` parameter (defaulting to `'latest'`). Proving a withdrawal therefore reads its storage proof at a recent L2 block, removing the archive-RPC dependency for old withdrawals — without changing the finalize waiting time (which is measured from the prove timestamp). Pass `strategy: 'earliest'` to restore the previous "first covering output" behaviour.

  Add `buildMigratedWithdrawal`, which reconstructs the Bedrock `Withdrawal` for a pre-Tectonic (V1/OVM) withdrawal that was migrated into the Bedrock `L2ToL1MessagePasser` during the Tectonic upgrade (these never emitted a `MessagePassed` event, so `getWithdrawals` cannot recover them). The result can be passed directly to `buildProveWithdrawal`, and to `getWithdrawalStatus` via its new optional `withdrawal` parameter (used when the receipt contains no `MessagePassed` event, so the status of a migrated withdrawal resolves instead of throwing `ReceiptContainsNoWithdrawalsError`). Also adds the `l1CrossDomainMessenger` address to the `mantle` and `mantleSepoliaTestnet` chain configs.

### Patch Changes

- 0ee1d42: Parse the Mantle deposit transaction `ethValue` and `ethTxValue` fields. The deposit transaction parser previously only handled the 8-field OP-stack layout and rejected Mantle's 9/10-field `DepositTx`, breaking `serializeTransaction` ↔ `parseTransaction` round-trips. The `mantle` and `mantleSepoliaTestnet` chains now also use the local `chainConfig` so the Mantle formatters/serializers are actually wired in.

## 0.1.0-alpha.2

### Minor Changes

- 0ee1d42: Add `estimateTotalFee`, `estimateInitiateMNTWithdrawalFee`, `estimateInitiateETHWithdrawalFee`, and `estimateInitiateERC20WithdrawalFee` public L2 actions. These estimate the total fee (L1 data fee + L2 execution fee + operator fee) of a transaction / withdrawal initiation via Mantle's `eth_estimateTotalFee` RPC method.

### Patch Changes

- 0ee1d42: Parse the Mantle deposit transaction `ethValue` and `ethTxValue` fields. The deposit transaction parser previously only handled the 8-field OP-stack layout and rejected Mantle's 9/10-field `DepositTx`, breaking `serializeTransaction` ↔ `parseTransaction` round-trips. The `mantle` and `mantleSepoliaTestnet` chains now also use the local `chainConfig` so the Mantle formatters/serializers are actually wired in.

## 0.0.1-alpha.1

### Patch Changes

- Fixed ERC20 withdrawal to correctly use `l2Token` from input instead of hardcoded value

## 0.0.1-alpha.0

### Patch Changes

- Alpha release
