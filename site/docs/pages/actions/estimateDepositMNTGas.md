---
outline: deep
description: Estimates gas to initiate a deposit MNT transaction on an L1, which executes a transaction on an L2.
---

# estimateDepositMNTGas

Estimates gas to initiate a [deposit MNT transaction](https://github.com/mantlenetworkio/mantle-v2/blob/v1.0.0-alpha.1/packages/contracts-bedrock/contracts/L1/L1StandardBridge.sol#L197) on an L1, which executes a transaction on an L2.

## Usage

The estimate simulates the deposit, so `account` must hold `amount` L1 MNT and have approved the L1StandardBridge to spend it (see [`depositMNT`](/actions/depositMNT)); otherwise the estimate reverts.

:::code-group

```ts [example.ts]
import { mantle } from '@mantleio/viem/chains'
import { parseEther } from 'viem'
import { account, publicClientL1 } from './config'

const gas = await publicClientL1.estimateDepositMNTGas({
  account,
  request: {
    amount: parseEther('1'),
  },
  targetChain: mantle,
})
```

```ts [config.ts]
import { createPublicClient, http } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { mainnet } from 'viem/chains'
import { publicActionsL1 } from '@mantleio/viem'

export const publicClientL1 = createPublicClient({
  chain: mainnet,
  transport: http()
}).extend(publicActionsL1())

// JSON-RPC Account
export const [account] = await window.ethereum.request({ method: 'eth_requestAccounts' })
// Local Account
export const account = privateKeyToAccount('0x...')
```

:::

## Returns

`bigint`

Gas required to execute the transaction on the L1.

## Parameters

### account

- **Type:** `Account | Address`

The Account to send the transaction from.

Accepts a [JSON-RPC Account](https://viem.sh/docs/clients/wallet#json-rpc-accounts) or [Local Account (Private Key, etc)](https://viem.sh/docs/clients/wallet#local-accounts-private-key-mnemonic-etc).

```ts
const gas = await client.estimateDepositMNTGas({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266', // [!code focus]
  request: {
    amount: parseEther('1'),
  },
  targetChain: mantle,
})
```

### request.amount

- **Type:** `bigint`

Amount of MNT (wei) to deposit. Pulled from the caller's L1 MNT (ERC-20) balance; requires an allowance to the L1StandardBridge.

```ts
const gas = await client.estimateDepositMNTGas({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    amount: parseEther('1'), // [!code focus]
  },
  targetChain: mantle,
})
```

### targetChain

- **Type:** [`Chain`](https://viem.sh/docs/glossary/types#chain)

The L2 chain, such as `mantle`. The transaction runs on L1, the client's chain; the action takes the L1 contract addresses from this chain.

```ts
import { mainnet } from 'viem/chains'

const gas = await client.estimateDepositMNTGas({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    amount: parseEther('1'),
  },
  chain: mainnet,
  targetChain: mantle, // [!code focus]
})
```

### chain (optional)

- **Type:** [`Chain`](https://viem.sh/docs/glossary/types#chain)
- **Default:** `client.chain`

The L1 chain; used to pick the contract address from `targetChain`.

```ts
import { mainnet } from 'viem/chains'

const gas = await client.estimateDepositMNTGas({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    amount: parseEther('1'),
  },
  chain: mainnet, // [!code focus]
  targetChain: mantle,
})
```

### maxFeePerGas (optional)

- **Type:** `bigint`

Total fee per gas (in wei), inclusive of `maxPriorityFeePerGas`.

```ts
const gas = await client.estimateDepositMNTGas({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    amount: parseEther('1'),
  },
  maxFeePerGas: parseGwei('20'), // [!code focus]
  targetChain: mantle,
})
```

### maxPriorityFeePerGas (optional)

- **Type:** `bigint`

Max priority fee per gas (in wei). Only applies to [EIP-1559 Transactions](https://viem.sh/docs/glossary/terms#eip-1559-transaction)

```ts
const gas = await client.estimateDepositMNTGas({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    amount: parseEther('1'),
  },
  maxFeePerGas: parseGwei('20'),
  maxPriorityFeePerGas: parseGwei('2'), // [!code focus]
  targetChain: mantle,
})
```

### nonce (optional)

- **Type:** `number`

Unique number identifying this transaction.

```ts
const gas = await client.estimateDepositMNTGas({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    amount: parseEther('1'),
  },
  nonce: 69, // [!code focus]
  targetChain: mantle,
})
```

### l1StandardBridgeAddress (optional)

- **Type:** `Address`
- **Default:** `targetChain.contracts.l1StandardBridge[chainId].address`

The address of the [Mantle L1StandardBridge contract](https://github.com/mantlenetworkio/mantle-v2/blob/v1.0.0-alpha.1/packages/contracts-bedrock/contracts/L1/L1StandardBridge.sol). Defaults to the L1StandardBridge contract specified on the `targetChain`.

If `l1StandardBridgeAddress` is provided, omit `targetChain` (the two are mutually exclusive).

```ts
const gas = await client.estimateDepositMNTGas({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    amount: parseEther('1'),
  },
  l1StandardBridgeAddress: mantle.contracts.l1StandardBridge[mainnet.id].address, // [!code focus]
})
```
