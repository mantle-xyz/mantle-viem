---
outline: deep
description: Initiates a ERC20 deposit transaction on an L1, which executes a transaction on an L2.
---

# depositERC20

Initiates a ERC20 deposit transaction on an L1, which executes a transaction on an L2.

Internally performs a contract write to the [`depositERC20` function](https://github.com/mantlenetworkio/mantle-v2/blob/v1.0.0-alpha.1/packages/contracts-bedrock/contracts/L1/L1StandardBridge.sol#L240) on the [Mantle L1StandardBridge contract](https://github.com/mantlenetworkio/mantle-v2/blob/v1.0.0-alpha.1/packages/contracts-bedrock/contracts/L1/L1StandardBridge.sol).

## Usage

:::code-group

```ts [example.ts]
import { mantle } from '@mantleio/viem/chains'
import { erc20Abi, parseEther } from 'viem'
import { waitForTransactionReceipt } from 'viem/actions'
import { mainnet } from 'viem/chains'
import { account, walletClientL1 } from './config'

// User might need to update allowance for first time deposit.
const approvalHash = await walletClientL1.writeContract({
  account,
  address: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa', // L1 mETH
  abi: erc20Abi,
  functionName: 'approve',
  args: [mantle.contracts.l1StandardBridge[mainnet.id].address, parseEther('1')],
})
await waitForTransactionReceipt(walletClientL1, { hash: approvalHash })

const hash = await walletClientL1.depositERC20({
  account,
  request: {
    l1Token: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa', // mETH on Ethereum
    l2Token: '0xcDA86A272531e8640cD7F1a92c01839911B90bb0', // mETH on Mantle
    amount: parseEther('1'),
  },
  targetChain: mantle,
})
```

```ts [config.ts]
import { createWalletClient, custom } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { mainnet } from 'viem/chains'
import { mantle } from '@mantleio/viem/chains'
import { walletActionsL1 } from '@mantleio/viem'

export const walletClientL1 = createWalletClient({
  chain: mainnet,
  transport: custom(window.ethereum)
}).extend(walletActionsL1())

// JSON-RPC Account
export const [account] = await walletClientL1.getAddresses()
// Local Account
export const account = privateKeyToAccount('0x...')
```

:::

## Returns

[`Hash`](https://viem.sh/docs/glossary/types#hash)

The [L1 Transaction](https://viem.sh/docs/glossary/terms#transaction) hash.

## Parameters

### account

- **Type:** `Account | Address`

The Account to send the transaction from.

Accepts a [JSON-RPC Account](https://viem.sh/docs/clients/wallet#json-rpc-accounts) or [Local Account (Private Key, etc)](https://viem.sh/docs/clients/wallet#local-accounts-private-key-mnemonic-etc).

```ts
const hash = await client.depositERC20({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266', // [!code focus]
  request: {
    l1Token: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa',
    l2Token: '0xcDA86A272531e8640cD7F1a92c01839911B90bb0',
    amount: parseEther('1'),
  },
  targetChain: mantle,
})
```

### request.l1Token

- **Type:** `Address`

The L1 token contract address.

```ts
const hash = await client.depositERC20({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    l1Token: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa', // [!code focus]
    l2Token: '0xcDA86A272531e8640cD7F1a92c01839911B90bb0',
    amount: parseEther('1'),
  },
  targetChain: mantle,
})
```

### request.l2Token

- **Type:** `Address`

The L2 token contract address.

```ts
const hash = await client.depositERC20({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    l1Token: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa',
    l2Token: '0xcDA86A272531e8640cD7F1a92c01839911B90bb0', // [!code focus]
    amount: parseEther('1'),
  },
  targetChain: mantle,
})
```

### request.amount

- **Type:** `bigint`

Amount (in the token's smallest unit) of `l1Token` to deposit. Pulled from the caller's L1 token balance, which requires an allowance to the L1StandardBridge.

```ts
const hash = await client.depositERC20({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    l1Token: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa',
    l2Token: '0xcDA86A272531e8640cD7F1a92c01839911B90bb0',
    amount: parseEther('1'), // [!code focus]
  },
  targetChain: mantle,
})
```

### request.to (optional)

- **Type:** `Address`

L2 Transaction recipient.

```ts
const hash = await client.depositERC20({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    l1Token: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa',
    l2Token: '0xcDA86A272531e8640cD7F1a92c01839911B90bb0',
    amount: parseEther('1'),
    to: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266', // [!code focus]
  },
  targetChain: mantle,
})
```

### targetChain

- **Type:** [`Chain`](https://viem.sh/docs/glossary/types#chain)

The L2 chain, such as `mantle`. The transaction runs on L1, the client's chain; the action takes the L1 contract addresses from this chain.

```ts
import { mainnet } from 'viem/chains'

const hash = await client.depositERC20({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    l1Token: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa',
    l2Token: '0xcDA86A272531e8640cD7F1a92c01839911B90bb0',
    amount: parseEther('1'),
  },
  chain: mainnet,
  targetChain: mantle, // [!code focus]
})
```

### chain (optional)

- **Type:** [`Chain`](https://viem.sh/docs/glossary/types#chain)
- **Default:** `client.chain`

The L1 chain. If there is a mismatch between the wallet's current chain & this chain, an error will be thrown.

```ts
import { mainnet } from 'viem/chains'

const hash = await client.depositERC20({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    l1Token: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa',
    l2Token: '0xcDA86A272531e8640cD7F1a92c01839911B90bb0',
    amount: parseEther('1'),
  },
  chain: mainnet, // [!code focus]
  targetChain: mantle,
})
```

### gas (optional)

- **Type:** `bigint`

Gas limit for transaction execution on the L1.

```ts
const hash = await client.depositERC20({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    l1Token: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa',
    l2Token: '0xcDA86A272531e8640cD7F1a92c01839911B90bb0',
    amount: parseEther('1'),
  },
  gas: 1_000_000n, // [!code focus]
  chain: mainnet,
  targetChain: mantle,
})
```

### maxFeePerGas (optional)

- **Type:** `bigint`

Total fee per gas (in wei), inclusive of `maxPriorityFeePerGas`.

```ts
const hash = await client.depositERC20({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    l1Token: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa',
    l2Token: '0xcDA86A272531e8640cD7F1a92c01839911B90bb0',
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
const hash = await client.depositERC20({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    l1Token: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa',
    l2Token: '0xcDA86A272531e8640cD7F1a92c01839911B90bb0',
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
const hash = await client.depositERC20({
  account: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
  request: {
    l1Token: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa',
    l2Token: '0xcDA86A272531e8640cD7F1a92c01839911B90bb0',
    amount: parseEther('1'),
  },
  nonce: 69, // [!code focus]
  targetChain: mantle,
})
```
