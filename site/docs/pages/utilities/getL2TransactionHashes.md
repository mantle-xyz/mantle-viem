---
description: Computes the L2 transaction hashes from an array of L1 "TransactionDeposited" logs.
---

# getL2TransactionHashes

Computes the L2 transaction hashes from an array of L1 `TransactionDeposited` logs.

Useful for extracting L2 hashes from an **L1 Transaction Receipt**.

## Import

```ts
import { getL2TransactionHashes } from '@mantleio/viem'
```

## Usage

```ts
import { getL2TransactionHashes } from '@mantleio/viem'

const receipt = await publicClientL1.getTransactionReceipt({
  hash: '0xac1f228e28589c958e89bae67e13266fd8e83dcbaf817d7084c648438ff1de2f',
})

const l2Hashes = getL2TransactionHashes(receipt) // [!code hl]
```

## Returns

`Hex[]`

The L2 transaction hashes.

## Parameters

### logs

- **Type:** `Log[]`

An array of L1 logs.

```ts
const l2Hashes = getL2TransactionHashes({
  logs: receipt.logs, // [!code focus]
})
```
