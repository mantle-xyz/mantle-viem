import { createClient, parseEther, parseGwei } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { expect, test } from "vitest";
import { accounts } from "~test/src/constants.js";
import { createRecordingTransport } from "~test/src/recordingTransport.js";
import { mantle } from "../chains/index.js";
import { estimateTotalFee } from "./estimateTotalFee.js";

const to = "0x70997970c51812dc3a010c7d01b50e0d17dc79c8";

function createMantleClient(
	account?: Parameters<typeof createClient>[0]["account"],
) {
	const { transport, requests } = createRecordingTransport({
		eth_estimateTotalFee: "0x4e76c6682f866",
	});
	return {
		client: createClient({ account, chain: mantle, transport }),
		requests,
	};
}

test("request body: one hex-encoded transaction object, no block tag", async () => {
	const { client, requests } = createMantleClient();
	const fee = await estimateTotalFee(client, {
		account: accounts[0].address,
		to,
		data: "0xdeadbeef",
		gas: 21000n,
		nonce: 7,
		value: parseEther("1"),
		maxFeePerGas: parseGwei("100"),
		maxPriorityFeePerGas: parseGwei("1"),
	});
	expect(fee).toBe(1380352669186150n);
	expect(requests).toEqual([
		{
			method: "eth_estimateTotalFee",
			params: [
				{
					from: "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266",
					to,
					data: "0xdeadbeef",
					gas: "0x5208",
					nonce: "0x7",
					value: "0xde0b6b3a7640000",
					maxFeePerGas: "0x174876e800",
					maxPriorityFeePerGas: "0x3b9aca00",
				},
			],
		},
	]);
});

test("account is optional: no `from` without one", async () => {
	const { client, requests } = createMantleClient();
	await estimateTotalFee(client, { to, value: parseEther("1") });
	expect(requests).toEqual([
		{
			method: "eth_estimateTotalFee",
			params: [{ to, value: "0xde0b6b3a7640000" }],
		},
	]);
});

test.each([
	["client JSON-RPC account", accounts[0].address, accounts[0].address],
	[
		// Only the address is sent; nothing is signed.
		"client local account",
		privateKeyToAccount(accounts[0].privateKey),
		"0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
	],
] as const)("`from` falls back to the %s", async (_, account, from) => {
	const { client, requests } = createMantleClient(account);
	await estimateTotalFee(client, { to, value: parseEther("1") });
	expect(requests).toEqual([
		{
			method: "eth_estimateTotalFee",
			params: [{ from, to, value: "0xde0b6b3a7640000" }],
		},
	]);
});
