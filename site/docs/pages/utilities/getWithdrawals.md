---
description: Gets the messages from a withdrawal initialization.
---

# getWithdrawals

Gets withdrawal messages emitted from the [`MessagePassed` log](https://github.com/mantlenetworkio/mantle-v2/blob/v1.0.0-alpha.1/packages/contracts-bedrock/contracts/L2/L2ToL1MessagePasser.sol#L60) from a withdrawal initialization.

## Import

```ts
import { getWithdrawals } from '@mantleio/viem'
```

## Usage

```ts
import { getWithdrawals } from '@mantleio/viem'

const receipt = await publicClientL2.getTransactionReceipt({
  hash: '0x0ef55c8c5e84393e980c2e2fe7c437636e2b023c16c469addbbf3f1a3b946db2',
})

const withdrawals = getWithdrawals(receipt) // [!code hl]
```

## Returns

`Withdrawal[]`

The withdrawal messages (`nonce`, `sender`, `target`, `mntValue`, `ethValue`, `gasLimit`, `data`, `withdrawalHash`).

## Parameters

### logs

- **Type:** `Log[]`

An array of L2 logs.

```ts
const withdrawals = getWithdrawals({
  logs: receipt.logs, // [!code focus]
})
```
