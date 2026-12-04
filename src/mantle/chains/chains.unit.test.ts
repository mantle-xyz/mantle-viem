import { createPublicClient, http } from "viem";
import { expect, test } from "vitest";
import { viemAtLeast } from "~test/src/viemVersion.js";
import { mantle } from "./mantle.js";
import { mantleHoodiTestnet } from "./mantleHoodiTestnet.js";
import { mantleSepoliaTestnet } from "./mantleSepoliaTestnet.js";

// Addresses read from the Mantle Hoodi L2 predeploys and the Ethereum Hoodi
// contracts, which point at each other; the portal and the L1StandardBridge
// proxies were both created in L1 block 2903012.
test("mantleHoodiTestnet: chain ids and Hoodi contracts", () => {
	const { contracts } = mantleHoodiTestnet;
	expect(mantleHoodiTestnet.id).toBe(50002);
	expect(mantleHoodiTestnet.sourceId).toBe(560048);
	expect(mantleHoodiTestnet.testnet).toBe(true);
	expect(contracts.l2OutputOracle).toEqual({
		560048: { address: "0x30b66A984caD0C8f5DD6A26712461Baff5C92912" },
	});
	expect(contracts.l1CrossDomainMessenger).toEqual({
		560048: { address: "0x54c5364aD227f985D04F75CBe01c925365985F78" },
	});
	expect(contracts.portal).toEqual({
		560048: {
			address: "0x8e15A37c4695261D4FEd9e15B651b4AC93eD1438",
			blockCreated: 2903012,
		},
	});
	expect(contracts.l1StandardBridge).toEqual({
		560048: {
			address: "0x0B2333ecb334b2CBDA5C1eC6a54e86e895A4af86",
			blockCreated: 2903012,
		},
	});
	expect(contracts.multicall3).toEqual({
		address: "0xcA11bde05977b3631167028862bE2a173976CA11",
		blockCreated: 0,
	});
	expect(contracts.l2Erc721Bridge).toBeUndefined();
});

test("mantleHoodiTestnet reuses Mantle's formatters and serializers", () => {
	expect(mantleHoodiTestnet.formatters).toBe(mantle.formatters);
	expect(mantleHoodiTestnet.serializers).toBe(mantle.serializers);
});

test.each([mantle, mantleSepoliaTestnet, mantleHoodiTestnet])(
	"$name: 2 s block time",
	(chain) => {
		expect(chain.blockTime).toBe(2_000);
	},
);

// viem >= 2.31 polls every min(max(blockTime / 2, 500), 4_000) ms by default
// (4 s without a blockTime) and caches block numbers for at most that long.
// Older versions ignore `blockTime` and keep 4 s.
test("a client on a Mantle chain polls every second by default from viem 2.31", () => {
	const client = createPublicClient({ chain: mantle, transport: http() });
	const expected = viemAtLeast("2.31.0") ? 1_000 : 4_000;
	expect(client.pollingInterval).toBe(expected);
	expect(client.cacheTime).toBe(expected);
});
