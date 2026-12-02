# Chains

The following chains are implemented on the Mantle Viem:

```ts
import {
  mantle, // [!code hl]
  mantleSepoliaTestnet, // [!code hl]
} from '@mantleio/viem/chains'
```

## Transaction receipts

On these chains, `getTransactionReceipt` and `waitForTransactionReceipt` return Mantle's fee fields converted to numbers. Each optional field is present only when the node returns it, and `"0x0"` stays zero. Up to 0.1.x the optional fields were passed through as hex strings.

| Field                              | Type                | Notes                                                                                                                                           |
| ---------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `l1GasPrice`, `l1GasUsed`, `l1Fee` | `bigint \| null`    |                                                                                                                                                 |
| `l1FeeScalar`                      | `number \| null`    | Legacy fee scalar.                                                                                                                              |
| `depositNonce`                     | `bigint` (optional) | Deposit receipts.                                                                                                                               |
| `depositReceiptVersion`            | `number` (optional) | As in viem's OP Stack formatter. Mantle nodes do not return it today.                                                                           |
| `l1BaseFeeScalar`                  | `bigint` (optional) | Before Arsia, some Mantle nodes return the legacy fee scalar here instead of in `l1FeeScalar`: a value with 6 decimals, where `10000n` is 0.01. |
| `l1BlobBaseFee`                    | `bigint` (optional) |                                                                                                                                                 |
| `l1BlobBaseFeeScalar`              | `number` (optional) |                                                                                                                                                 |
| `operatorFeeScalar`                | `number` (optional) | Present while an operator fee is set.                                                                                                           |
| `operatorFeeConstant`              | `bigint` (optional) | Present while an operator fee is set.                                                                                                           |
| `tokenRatio`                       | `bigint` (optional) | ETH-to-MNT price ratio that converts the L1 fee into MNT.                                                                                       |
| `daFootprintGasScalar`             | `number` (optional) |                                                                                                                                                 |

Deposit transactions keep `mint`, `ethValue`, `ethTxValue`, `isSystemTx` and `sourceHash` both in blocks fetched with `includeTransactions: true` and in `getTransaction` results.
