---
outline: deep
description: Gets time until the L2 withdrawal transaction is ready to be proved.
---

# getTimeToProve

Gets time until the L2 withdrawal transaction is ready to be proved. Used for the [Withdrawal](/guides/withdrawals) flow.

Internally calls [`getTimeToNextL2Output`](/actions/getTimeToNextL2Output).

## Usage

:::code-group

```ts [example.ts]
import { publicClientL1, publicClientL2 } from './config'

const receipt = await publicClientL2.getTransactionReceipt({
  hash: '0x0ef55c8c5e84393e980c2e2fe7c437636e2b023c16c469addbbf3f1a3b946db2',
})

const { // [!code hl]
  interval, // [!code hl]
  seconds, // [!code hl]
  timestamp, // [!code hl]
} = await publicClientL1.getTimeToProve({ // [!code hl]
  receipt, // [!code hl]
  targetChain: publicClientL2.chain, // [!code hl]
}) // [!code hl]
```

```ts [config.ts]
import { publicActionsL1 } from '@mantleio/viem'
import { mantle } from '@mantleio/viem/chains'
import { createPublicClient, custom, http } from 'viem'
import { mainnet } from 'viem/chains'

export const publicClientL1 = createPublicClient({
  chain: mainnet,
  transport: http(),
}).extend(publicActionsL1())
export const publicClientL2 = createPublicClient({
  chain: mantle,
  transport: http(),
})
```

:::

## Returns

`{ interval: number, seconds: number, timestamp?: number }`

- `interval`: the nominal time between L2 outputs, `SUBMISSION_INTERVAL × L2_BLOCK_TIME` read from the `L2OutputOracle`. It is the contract's minimum, not the proposer's actual cadence, and not a maximum wait.
- `seconds`: estimated seconds until the transaction can be proved. It is `0` when the latest L2 output's block number is greater than or equal to the receipt's block number.
- `timestamp`: estimated time when the transaction can be proved (Unix time in milliseconds), or `undefined` when `seconds` is `0`.

The estimate is a heuristic; actual proposal times can be earlier or later. `seconds` is also `0` when the local clock is behind the latest output's L1 timestamp, in which case `0` does not guarantee the withdrawal is ready. Use [`getWithdrawalStatus`](/actions/getWithdrawalStatus) to check.

## Parameters

### receipt

- **Type:** `TransactionReceipt`

The transaction receipt.

```ts
const time = await publicClientL1.getTimeToProve({
  receipt, // [!code focus]
  targetChain: mantle,
})
```

### targetChain

- **Type:** [`Chain`](https://viem.sh/docs/glossary/types#chain)

The L2 chain.

```ts
const time = await publicClientL1.getTimeToProve({
  receipt,
  targetChain: mantle, // [!code focus]
})
```

### intervalBuffer (optional)

- **Type:** `number`
- **Default:** `1.1`

The buffer to account for discrepancies between non-deterministic time intervals.

```ts
const time = await publicClientL1.getTimeToProve({
  intervalBuffer: 1.2, // [!code focus]
  receipt,
  targetChain: mantle,
})
```

### l2OutputOracleAddress (optional)

- **Type:** `Address`
- **Default:** `targetChain.contracts.l2OutputOracle[chainId].address`

The address of the [L2 Output Oracle contract](https://github.com/mantlenetworkio/mantle-v2/blob/v1.0.0-alpha.1/packages/contracts-bedrock/contracts/L1/L2OutputOracle.sol). Defaults to the L2 Output Oracle contract specified on the `targetChain`.

If `l2OutputOracleAddress` is provided, omit `targetChain` (the two are mutually exclusive).

```ts
const time = await publicClientL1.getTimeToProve({
  receipt,
  l2OutputOracleAddress: mantle.contracts.l2OutputOracle[mainnet.id].address, // [!code focus]
})
```
