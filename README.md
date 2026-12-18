<br/>

<p align="center">
  <a href="https://viem.mantle.xyz/">
  <h1>Mantle Viem</h1>
  </a>
</p>

<p align="center">
  Viem Extension for Mantle Chain
<p>

<br>

## Features

- Simplifies cross L1 & L2 interactions
- Seamless extension to [Viem](https://github.com/wagmi-dev/viem)
- TypeScript ready
- Test suite running against [forked](https://ethereum.org/en/glossary/#fork) Ethereum network

## Overview

```ts [example.ts]
// import modules
import { walletActionsL1 } from '@mantleio/viem'
import { mantle } from '@mantleio/viem/chains'
import { createWalletClient, custom, erc20Abi, parseEther } from 'viem'
import { waitForTransactionReceipt } from 'viem/actions'
import { mainnet } from 'viem/chains'

// create wallet clients
export const walletClientL1 = createWalletClient({
  chain: mainnet,
  transport: custom(window.ethereum),
}).extend(walletActionsL1())

const [account] = await walletClientL1.getAddresses()

// approve the L1StandardBridge to spend the MNT (an ERC-20 on Ethereum)
const approvalHash = await walletClientL1.writeContract({
  account,
  address: '0x3c3a81e81dc49A522A592e7622A7E711c06bf354', // MNT on Ethereum
  abi: erc20Abi,
  functionName: 'approve',
  args: [mantle.contracts.l1StandardBridge[mainnet.id].address, parseEther('1')],
})
await waitForTransactionReceipt(walletClientL1, { hash: approvalHash })

// perform an action
const hash = await walletClientL1.depositMNT({
  account,
  request: {
    amount: parseEther('1'),
  },
  targetChain: mantle,
})
```

## Contributing

If you're interested in contributing, please read the [contributing docs](CONTRIBUTING.md) **before submitting a pull request**.

## License

[MIT](LICENSE.md) License
