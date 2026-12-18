import { type Assign, type Chain, defineChain } from "viem";
import { chainConfig } from "../chainConfig.js";

const sourceId = 1; // mainnet

const definition = {
	...chainConfig,
	id: 5000,
	name: "Mantle",
	// The 2 s L2 block, not the 200 ms flashblocks. viem >= 2.31 derives the
	// default polling interval and cache time of clients from it.
	blockTime: 2_000,
	nativeCurrency: {
		decimals: 18,
		name: "MNT",
		symbol: "MNT",
	},
	rpcUrls: {
		default: { http: ["https://rpc.mantle.xyz"] },
	},
	blockExplorers: {
		default: {
			name: "Mantle Explorer",
			url: "https://mantlescan.xyz/",
			apiUrl: "https://api.mantlescan.xyz/api",
		},
	},
	contracts: {
		...chainConfig.contracts,
		l2Erc721Bridge: undefined,
		l2OutputOracle: {
			[sourceId]: {
				address: "0x31d543e7BE1dA6eFDc2206Ef7822879045B9f481",
			},
		},
		l1CrossDomainMessenger: {
			[sourceId]: {
				address: "0x676A795fe6E43C17c668de16730c3F690FEB7120",
			},
		},
		portal: {
			[sourceId]: {
				address: "0xc54cb22944F2bE476E02dECfCD7e3E7d3e15A8Fb",
				blockCreated: 19434938,
			},
		},
		l1StandardBridge: {
			[sourceId]: {
				address: "0x95fC37A27a2f68e3A647CDc081F0A89bb47c3012",
				blockCreated: 17577718,
			},
		},
		multicall3: {
			address: "0xcA11bde05977b3631167028862bE2a173976CA11",
			blockCreated: 304717,
		},
	},
	sourceId,
} as const;

// Typed with public viem types only: the type inferred from `defineChain`
// spells out the installed viem's whole Chain shape, private paths included.
export const mantle: Assign<
	Chain<undefined>,
	typeof definition
> = /*#__PURE__*/ defineChain(definition);
