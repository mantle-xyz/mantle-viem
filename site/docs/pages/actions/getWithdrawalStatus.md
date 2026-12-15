---
outline: deep
description: Returns the current status of a withdrawal. 
---

# getWithdrawalStatus

Returns the current status of a withdrawal. Used for the [Withdrawal](/guides/withdrawals) flow.

## Usage

:::code-group

```ts [example.ts]
import { account, publicClientL1, publicClientL2 } from './config'

const receipt = await publicClientL2.getTransactionReceipt({
  hash: '0x7b5cedccfaf9abe6ce3d07982f57bcb9176313b019ff0fc602a0b70342fe3147',
})

const status = await publicClientL1.getWithdrawalStatus({ // [!code hl]
  receipt, // [!code hl]
  targetChain: publicClientL2.chain, // [!code hl]
}) // [!code hl]
// "ready-to-prove" // [!code hl]
```

```ts [config.ts]
import { publicActionsL1, publicActionsL2 } from '@mantleio/viem'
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
}).extend(publicActionsL2())
```

:::

## Returns

`"waiting-to-prove" | "ready-to-prove" | "waiting-to-finalize" | "ready-to-finalize" | "finalized"`

## Parameters

### receipt

- **Type:** `TransactionReceipt`

The transaction receipt.

```ts
const status = await publicClientL1.getWithdrawalStatus({
  receipt, // [!code focus]
  targetchain: mantle,
})
```

### logIndex (optional)

- **Type:** `number`
- **Default:** `0`

Which withdrawal of the receipt to check when one transaction initiates several: the 0-based index among the receipt's `MessagePassed` events (`1` is the second withdrawal), not the raw log index. A negative, non-integer or out-of-range value throws `InvalidWithdrawalLogIndexError` before any L1 request. A receipt without `MessagePassed` events throws `ReceiptContainsNoWithdrawalsError` at the default `0`, unless you pass a migrated `withdrawal`.

```ts
const status = await publicClientL1.getWithdrawalStatus({
  receipt,
  logIndex: 1, // [!code focus]
  targetChain: mantle,
})
```

### targetChain

- **Type:** [`Chain`](https://viem.sh/docs/glossary/types#chain)

The L2 chain.

```ts
const status = await publicClientL1.getWithdrawalStatus({
  receipt,
  targetchain: mantle, // [!code focus]
})
```

### l2OutputOracleAddress (optional)

- **Type:** `Address`
- **Default:** `targetChain.contracts.l2OutputOracle[chainId].address`

The address of the [L2 Output Oracle contract](https://github.com/mantlenetworkio/mantle-v2/blob/v1.0.0-alpha.1/packages/contracts-bedrock/contracts/L1/L2OutputOracle.sol). Defaults to the L2 Output Oracle contract specified on the `targetChain`.

If a `l2OutputOracleAddress` is provided, the `targetChain` parameter becomes optional.

```ts
const status = await publicClientL1.getWithdrawalStatus({
  receipt,
  l2OutputOracleAddress: '0xbEb5Fc579115071764c7423A4f12eDde41f106Ed' // [!code focus]
  portalAddress: '0xbEb5Fc579115071764c7423A4f12eDde41f106Ed'
})
```

### portalAddress (optional)

- **Type:** `Address`
- **Default:** `targetChain.contracts.portal[chainId].address`

The address of the [Portal contract](https://github.com/mantlenetworkio/mantle-v2/blob/v1.0.0-alpha.1/packages/contracts-bedrock/contracts/L1/OptimismPortal.sol). Defaults to the L2 Output Oracle contract specified on the `targetChain`.

If a `portalAddress` is provided, the `targetChain` parameter becomes optional.

```ts
const status = await publicClientL1.getWithdrawalStatus({
  receipt,
  l2OutputOracleAddress: '0xbEb5Fc579115071764c7423A4f12eDde41f106Ed',
  portalAddress: '0xbEb5Fc579115071764c7423A4f12eDde41f106Ed', // [!code focus]
})
```

### withdrawal (optional)

- **Type:** `Withdrawal`

For a **migrated (pre-Tectonic) withdrawal**, reconstruct the withdrawal with [`buildMigratedWithdrawal`](/actions/buildMigratedWithdrawal) using `receipt.transactionHash`. The receipt and withdrawal must come from the **same L2 transaction**. The SDK checks output coverage using the receipt's block number and looks up the proof using the supplied withdrawal hash. It does not verify that the two belong together.

It is only used when the receipt has no `MessagePassed` event and `logIndex` is `0` (the default); a non-zero `logIndex` on such a receipt throws `InvalidWithdrawalLogIndexError`. When the receipt has `MessagePassed` events, this parameter is ignored.

```ts
const withdrawal = await publicClientL2.buildMigratedWithdrawal({
  legacyTxHash: receipt.transactionHash,
})

const status = await publicClientL1.getWithdrawalStatus({
  receipt,
  withdrawal, // [!code focus]
  targetChain: mantle,
})
```
