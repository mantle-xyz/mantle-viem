---
outline: deep
description: Waits until the withdrawal transaction can be finalized.
---

# waitToFinalize

Waits until the withdrawal transaction can be finalized. Used for the [Withdrawal](/guides/withdrawals) flow.

Internally calls [`getTimeToFinalize`](/actions/getTimeToFinalize) and waits the returned `seconds`, then checks again until the latest L1 block is past the deadline.

## Usage

:::code-group

```ts [example.ts]
import { getWithdrawals } from '@mantleio/viem'
import { mantle } from '@mantleio/viem/chains'
import { publicClientL1, publicClientL2 } from './config'

const receipt = await publicClientL2.getTransactionReceipt({
  hash: '0x0ef55c8c5e84393e980c2e2fe7c437636e2b023c16c469addbbf3f1a3b946db2',
})

const [message] = getWithdrawals(receipt)

await publicClientL1.waitToFinalize({ // [!code hl]
  withdrawalHash: message.withdrawalHash, // [!code hl]
  targetChain: mantle, // [!code hl]
}) // [!code hl]
```

```ts [config.ts]
import { publicActionsL1 } from '@mantleio/viem'
import { mantle } from '@mantleio/viem/chains'
import { createPublicClient, http } from 'viem'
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

`void`

Resolves once the proven withdrawal can be finalized.

## Parameters

### targetChain

- **Type:** [`Chain`](https://viem.sh/docs/glossary/types#chain)

The L2 chain.

```ts
await publicClientL1.waitToFinalize({
  withdrawalHash: '0x...', // [!code focus]
  targetChain: mantle, // [!code focus]
})
```

### withdrawalHash

- **Type:** `Hash`

The withdrawal hash.

```ts
await publicClientL1.waitToFinalize({
  withdrawalHash: '0x...', // [!code focus]
  targetChain: mantle,
})
```

### l2OutputOracleAddress (optional)

- **Type:** `Address`
- **Default:** `targetChain.contracts.l2OutputOracle[chainId].address`

The address of the [L2 Output Oracle contract](https://github.com/mantlenetworkio/mantle-v2/blob/v1.0.0-alpha.1/packages/contracts-bedrock/contracts/L1/L2OutputOracle.sol). Defaults to the L2 Output Oracle contract specified on the `targetChain`.

Pass `l2OutputOracleAddress` and `portalAddress` together, without `targetChain`; neither works alone.

```ts
await publicClientL1.waitToFinalize({
  withdrawalHash: '0x...',
  l2OutputOracleAddress: mantle.contracts.l2OutputOracle[mainnet.id].address, // [!code focus]
  portalAddress: mantle.contracts.portal[mainnet.id].address,
})
```

### portalAddress (optional)

- **Type:** `Address`
- **Default:** `targetChain.contracts.portal[chainId].address`

The address of the [Portal contract](https://github.com/mantlenetworkio/mantle-v2/blob/v1.0.0-alpha.1/packages/contracts-bedrock/contracts/L1/OptimismPortal.sol). Defaults to the Portal contract specified on the `targetChain`.

Pass `l2OutputOracleAddress` and `portalAddress` together, without `targetChain`; neither works alone.

```ts
await publicClientL1.waitToFinalize({
  withdrawalHash: '0x...',
  l2OutputOracleAddress: mantle.contracts.l2OutputOracle[mainnet.id].address,
  portalAddress: mantle.contracts.portal[mainnet.id].address, // [!code focus]
})
```
