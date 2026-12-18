---
outline: deep
description: Waits until the L2 withdrawal transaction is ready to be proved.
---

# waitToProve

Waits until the L2 withdrawal transaction is ready to be proved. Used for the [Withdrawal](/guides/withdrawals) flow.

Internally calls [`getTimeToNextL2Output`](/actions/getTimeToNextL2Output) and waits the returned `seconds`.

## Usage

:::code-group

```ts [example.ts]
import { publicClientL1, publicClientL2 } from './config'

const receipt = await publicClientL2.getTransactionReceipt({
  hash: '0x0ef55c8c5e84393e980c2e2fe7c437636e2b023c16c469addbbf3f1a3b946db2',
})
const { output, withdrawal } = await publicClientL1.waitToProve({ // [!code hl]
  receipt, // [!code hl]
  targetChain: publicClientL2.chain, // [!code hl]
}) // [!code hl]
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

`WaitToProveReturnType`

The L2 output and the receipt's first withdrawal message.

`waitToProve` takes no `logIndex`. When the transaction initiates several withdrawals (several `MessagePassed` events), it always returns the first one. The returned `output` covers the transaction's L2 block, so you can reuse it for the other withdrawals of the transaction. To prove another one, select it with [`getWithdrawals`](/utilities/getWithdrawals) and pass it with the same `output` to [`buildProveWithdrawal`](/actions/buildProveWithdrawal):

```ts
import { getWithdrawals } from '@mantleio/viem'

const withdrawal = getWithdrawals(receipt)[1] // the second withdrawal
if (!withdrawal) throw new Error('Withdrawal not found')

const { output } = await publicClientL1.waitToProve({
  receipt,
  targetChain: publicClientL2.chain,
})

const args = await publicClientL2.buildProveWithdrawal({
  output,
  withdrawal,
})
```

## Parameters

### receipt

- **Type:** `TransactionReceipt`

The transaction receipt.

```ts
const { output, withdrawal } = await publicClientL1.waitToProve({
  receipt, // [!code focus]
  targetChain: mantle,
})
```

### targetChain

- **Type:** [`Chain`](https://viem.sh/docs/glossary/types#chain)

The L2 chain.

```ts
const { output, withdrawal } = await publicClientL1.waitToProve({
  receipt,
  targetChain: mantle, // [!code focus]
})
```

### l2OutputOracleAddress (optional)

- **Type:** `Address`
- **Default:** `targetChain.contracts.l2OutputOracle[chainId].address`

The address of the [L2 Output Oracle contract](https://github.com/mantlenetworkio/mantle-v2/blob/v1.0.0-alpha.1/packages/contracts-bedrock/contracts/L1/L2OutputOracle.sol). Defaults to the L2 Output Oracle contract specified on the `targetChain`.

If `l2OutputOracleAddress` is provided, omit `targetChain` (the two are mutually exclusive).

```ts
const { output, withdrawal } = await publicClientL1.waitToProve({
  receipt,
  l2OutputOracleAddress: mantle.contracts.l2OutputOracle[mainnet.id].address, // [!code focus]
})
```
