# Chains

The following chains are implemented on the Mantle Viem:

```ts
import {
  mantle, // [!code hl]
  mantleHoodiTestnet, // [!code hl]
  mantleSepoliaTestnet, // [!code hl]
} from '@mantleio/viem/chains'
```

| Chain                  | Chain ID | Settles on (`sourceId`) |
| ---------------------- | -------- | ----------------------- |
| `mantle`               | 5000     | Ethereum, 1             |
| `mantleSepoliaTestnet` | 5003     | Sepolia, 11155111       |
| `mantleHoodiTestnet`   | 50002    | Hoodi, 560048           |

Each chain uses Mantle's transaction formatters and serializers, and lists its L1 contracts (L2 output oracle, portal, L1 standard bridge and L1 cross-domain messenger) under its `sourceId`.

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

Mantle nodes may return `blockTimestamp` on transactions and receipt logs. viem converts this field from a hexadecimal string to a `bigint` starting with version 2.42.1 for receipt logs and 2.48.6 for transactions. From these versions, the corresponding field is typed as `bigint | undefined`. Earlier versions leave the value as a hexadecimal string when present and omit the field from the corresponding type. We recommend using viem 2.48.6 or later when reading this field.

## Block time

Each chain sets `blockTime: 2_000`, Mantle's full 2 s L2 block time (not its 200 ms flashblocks). viem 2.31.0 and later derive client defaults from it, so a client created with one of these chains behaves as follows:

- It polls every 1 s instead of 4 s by default (`pollingInterval`). This applies to the `watch*` actions (`watchBlockNumber`, `watchBlocks`, `watchEvent`, `watchContractEvent`, `watchPendingTransactions`) and to `waitForTransactionReceipt`.
- It caches the block number for 1 s instead of 4 s (`cacheTime`). From viem 2.57.11, the cache time stays capped at half the block time even when you set `pollingInterval`, so pass `cacheTime` as well to cache longer. Before 2.57.11, it follows `pollingInterval`.
- From viem 2.57.15, if you set a `pollingInterval` above 1 s, a polling `watchBlockNumber` or `watchBlocks` (the default over HTTP) also emits the blocks skipped between polls, unless you pass `emitMissed: false`. `watchBlocks` does so only for the `latest` (default) and `pending` block tags and only for gaps of up to 100 blocks; after a longer gap it emits only the latest block. Pass `emitMissed: true` to always emit the skipped blocks.
- From viem 2.38.0, `sendTransactionSync`, `writeContractSync` and `sendCallsSync` default to a 6 s timeout instead of 5 s.

Pass `pollingInterval` and `cacheTime` to `createPublicClient` or `createWalletClient` to choose other values. viem versions before 2.31.0 ignore `blockTime` and keep their 4 s default.

The withdrawal waiting actions of this package (`waitForNextL2Output`, `waitToProve`, `waitToFinalize`) run on an L1 client, whose chain is not a Mantle chain, so their polling does not change.

## Mantle Hoodi from an L1 client

viem exports Ethereum Hoodi (`hoodi` from `viem/chains`) from 2.23.14, and its multicall3 contract from 2.27.0. With an older viem, define the L1 chain yourself. Include multicall3: `getTimeToNextL2Output` and the actions built on it batch their L1 reads with it.

```ts [example.ts]
import { publicActionsL1 } from '@mantleio/viem'
import { mantleHoodiTestnet } from '@mantleio/viem/chains'
import { createPublicClient, defineChain, http } from 'viem'

const hoodi = defineChain({
  id: 560_048,
  name: 'Hoodi',
  nativeCurrency: { name: 'Hoodi Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.hoodi.ethpandaops.io'] } },
  contracts: {
    multicall3: {
      address: '0xcA11bde05977b3631167028862bE2a173976CA11',
      blockCreated: 2589,
    },
  },
  testnet: true,
})

const publicClientL1 = createPublicClient({
  chain: hoodi,
  transport: http(),
}).extend(publicActionsL1())

const output = await publicClientL1.getL2Output({
  l2BlockNumber: 8_126_000n,
  targetChain: mantleHoodiTestnet,
})
```

On Hoodi the L2 output oracle's `SUBMISSION_INTERVAL` is 450 blocks (15 min), a minimum, while outputs are currently proposed less often. `getTimeToNextL2Output` and `getTimeToProve` use the on-chain interval, so their estimates can be early on Hoodi. `waitForNextL2Output` and `waitToProve` keep polling until the output is actually proposed.
