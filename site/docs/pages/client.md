# Client [Setting up your Viem Client with Mantle]

You can import individual Mantle actions or add them to a viem client with `.extend()`.

## Usage

### Standalone actions

Import an action and its parameter, return, and error types from `@mantleio/viem` or `@mantleio/viem/actions`. Pass the client as the first argument. The root package also exports `Withdrawal` and the ETH, MNT, and ERC20 request types for deposits and withdrawals.

```ts
import type { DepositETHRequest } from '@mantleio/viem'
import { estimateDepositETHGas } from '@mantleio/viem/actions'
import { mantle } from '@mantleio/viem/chains'
import { createPublicClient, http, parseEther } from 'viem'
import { mainnet } from 'viem/chains'

const client = createPublicClient({ chain: mainnet, transport: http() })
const [account] = await window.ethereum.request({ method: 'eth_requestAccounts' })
const request: DepositETHRequest = { amount: parseEther('0.001') }
const gas = await estimateDepositETHGas(client, {
  account,
  request,
  targetChain: mantle,
})
```

### Layer 1 Extensions

```ts
import { walletActionsL1 } from '@mantleio/viem' // [!code hl]
import { createPublicClient, createWalletClient, http } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { mainnet } from 'viem/chains'

const walletClient = createWalletClient({
  account: privateKeyToAccount('0x...'),
  chain: mainnet,
  transport: http(),
}).extend(walletActionsL1()) // [!code hl]

const hash = await walletClient.depositMNT({/* ... */})
```

### Layer 2 Extensions

```ts
import { publicActionsL2 } from '@mantleio/viem' // [!code hl]
import { mantle } from '@mantleio/viem/chains'
import { createPublicClient, http } from 'viem'

const publicClient = createPublicClient({
  chain: mantle,
  transport: http(),
}).extend(publicActionsL2()) // [!code hl]

const args = await publicClient.buildProveWithdrawal({/* ... */})
```

## Extensions

### `walletActionsL1`

A suite of [Wallet Actions](/actions/depositMNT) for suited for development with **Layer 1** chains that interact with **Layer 2 (Mantle)** chain.

```ts
import { walletActionsL1 } from '@mantleio/viem'
```

### `publicActionsL1`

A suite of [Public Actions](/actions/estimateFinalizeWithdrawalGas) suited for development with **Layer 1** chains. These actions provide functionalities specific to public clients operating at the Layer 1 level, enabling them to interact seamlessly with Mantle.

```ts
import { publicActionsL1 } from '@mantleio/viem'
```

### `walletActionsL2`

A suite of [Wallet Actions](/actions/initiateMNTWithdrawal) suited for development with **Layer 2 (Mantle)** chain. These actions are tailored for wallets operating on Layer 2, providing advanced features and integrations necessary for Layer 2 financial operations.

```ts
import { walletActionsL2 } from '@mantleio/viem'
```

### `publicActionsL2`

A suite of [Public Actions](/actions/buildProveWithdrawal) for suited for development with **Layer 2 (Mantle)** chain.

```ts
import { publicActionsL2 } from '@mantleio/viem'
```
