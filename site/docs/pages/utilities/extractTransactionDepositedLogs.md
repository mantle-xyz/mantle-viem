---
description: Extracts "TransactionDeposited" logs from an opaque array of logs.
---

# extractTransactionDepositedLogs

Extracts `TransactionDeposited` logs from an opaque array of logs.

## Import

```ts
import { extractTransactionDepositedLogs } from '@mantleio/viem'
```

## Usage

```ts
import { extractTransactionDepositedLogs } from '@mantleio/viem'

const receipt = await publicClientL1.getTransactionReceipt({
  hash: '0xac1f228e28589c958e89bae67e13266fd8e83dcbaf817d7084c648438ff1de2f',
})

const logs = extractTransactionDepositedLogs(receipt)
// [
//   { args: { ... }, blockHash: '0x...', eventName: 'TransactionDeposited'  },
// ]
```

## Returns

`Log[]`

The `TransactionDeposited` logs.

## Parameters

### logs

- **Type:** `Log[]`

An array of opaque logs.

```ts
const logs = extractTransactionDepositedLogs({
  logs: receipt.logs, // [!code focus]
})
```
