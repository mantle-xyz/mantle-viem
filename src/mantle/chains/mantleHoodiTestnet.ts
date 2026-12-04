import { type Assign, type Chain, defineChain } from "viem";
import { chainConfig } from "../chainConfig.js";

const sourceId = 560_048; // hoodi

const definition = {
	...chainConfig,
	id: 50002,
	name: "Mantle Hoodi Testnet",
	blockTime: 2_000, // see mantle.ts
	nativeCurrency: {
		decimals: 18,
		name: "MNT",
		symbol: "MNT",
	},
	rpcUrls: {
		default: { http: ["https://rpc.hoodi.mantle.xyz"] },
	},
	blockExplorers: {
		default: {
			name: "Mantle Hoodi Testnet Explorer",
			url: "https://explorer.hoodi.mantle.xyz/",
			apiUrl: "https://explorer.hoodi.mantle.xyz/api",
		},
	},
	contracts: {
		...chainConfig.contracts,
		l2Erc721Bridge: undefined,
		l2OutputOracle: {
			[sourceId]: {
				address: "0x30b66A984caD0C8f5DD6A26712461Baff5C92912",
			},
		},
		l1CrossDomainMessenger: {
			[sourceId]: {
				address: "0x54c5364aD227f985D04F75CBe01c925365985F78",
			},
		},
		portal: {
			[sourceId]: {
				address: "0x8e15A37c4695261D4FEd9e15B651b4AC93eD1438",
				blockCreated: 2903012,
			},
		},
		l1StandardBridge: {
			[sourceId]: {
				address: "0x0B2333ecb334b2CBDA5C1eC6a54e86e895A4af86",
				blockCreated: 2903012,
			},
		},
		// Preinstalled in the L2 genesis.
		multicall3: {
			address: "0xcA11bde05977b3631167028862bE2a173976CA11",
			blockCreated: 0,
		},
	},
	testnet: true,
	sourceId,
} as const;

// Typed with public viem types only (see mantle.ts).
export const mantleHoodiTestnet: Assign<
	Chain<undefined>,
	typeof definition
> = /*#__PURE__*/ defineChain(definition);
