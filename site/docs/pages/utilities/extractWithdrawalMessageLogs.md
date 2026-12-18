---
description: Extracts "MessagePassed" logs from a withdrawal initialization from an opaque array of logs.
---

# extractWithdrawalMessageLogs

Extracts [`MessagePassed` logs](https://github.com/mantlenetworkio/mantle-v2/blob/v1.0.0-alpha.1/packages/contracts-bedrock/contracts/L2/L2ToL1MessagePasser.sol#L60) from a withdrawal initialization from an opaque array of logs.

## Import

```ts
import { extractWithdrawalMessageLogs } from '@mantleio/viem'
```

## Usage

```ts
import { extractWithdrawalMessageLogs } from '@mantleio/viem'

const receipt = await publicClientL2.getTransactionReceipt({
  hash: '0x0ef55c8c5e84393e980c2e2fe7c437636e2b023c16c469addbbf3f1a3b946db2',
})

const logs = extractWithdrawalMessageLogs(receipt)
// [
//   { args: { ... }, blockHash: '0x...', eventName: 'MessagePassed'  },
// ]
```

## Returns

`Log[]`

The `MessagePassed` logs.

## Parameters

### logs

- **Type:** `Log[]`

An array of opaque logs.

```ts
const logs = extractWithdrawalMessageLogs({
  logs: receipt.logs, // [!code focus]
})
```
