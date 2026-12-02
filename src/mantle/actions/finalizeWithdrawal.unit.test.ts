import {
	type Address,
	createClient,
	decodeFunctionData,
	type Hex,
	keccak256,
	numberToHex,
	parseAbi,
} from "viem";
import { sepolia } from "viem/chains";
import { expect, test } from "vitest";
import { accounts } from "~test/src/constants.js";
import {
	createRecordingTransport,
	type RecordedRequest,
} from "~test/src/recordingTransport.js";
import { mantleSepoliaTestnet } from "../chains/mantleSepoliaTestnet.js";
import { estimateFinalizeWithdrawalGas } from "./estimateFinalizeWithdrawalGas.js";
import { finalizeWithdrawal } from "./finalizeWithdrawal.js";

// Written by hand so the field order does not come from src/mantle/abis.ts.
// Its selector (0x2e71d4a4) is in the deployed Mantle mainnet portal.
const finalizeAbi = parseAbi([
	"function finalizeWithdrawalTransaction((uint256 nonce, address sender, address target, uint256 mntValue, uint256 ethValue, uint256 gasLimit, bytes data) _tx)",
]);

// Fixed Mantle Sepolia sample from finalizeWithdrawal.test.ts. Its
// withdrawalHash equals keccak256(abi.encode(nonce, sender, target, mntValue,
// ethValue, gasLimit, data)), checked with foundry `cast`.
const withdrawal = {
	nonce:
		1766847064778384329583297500742918515827483896875618958121606201292655218n,
	sender: "0x4200000000000000000000000000000000000007",
	target: "0x37dAC5312e31Adb8BB0802Fc72Ca84DA5cDfcb4c",
	ethValue: 0n,
	gasLimit: 287624n,
	mntValue: 1000000000000000000n,
	data: "0xff8daf150001000000000000000000000000000000000000000000000000000000008a72000000000000000000000000420000000000000000000000000000000000001000000000000000000000000021f308067241b2028503c07bd7cb3751ffab0fb20000000000000000000000000000000000000000000000000de0b6b3a76400000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000e000000000000000000000000000000000000000000000000000000000000000a4f407a99e000000000000000000000000c3ac498cdfb6e1dcfa17cbc55e514560f26a1922000000000000000000000000c3ac498cdfb6e1dcfa17cbc55e514560f26a19220000000000000000000000000000000000000000000000000de0b6b3a76400000000000000000000000000000000000000000000000000000000000000000080000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000",
	withdrawalHash:
		"0xa490493880743334cb2a899bc3659363c6263c78fc7f6bf59c2e0e932758b728",
} as const;

function createL1Client() {
	const { transport, requests } = createRecordingTransport({
		eth_chainId: numberToHex(sepolia.id),
		eth_sendTransaction: `0x${"00".repeat(32)}`,
		eth_estimateGas: "0x5208",
	});
	return { client: createClient({ chain: sepolia, transport }), requests };
}

function expectFinalizeCall(requests: RecordedRequest[], method: string) {
	const [tx] = requests.find((request) => request.method === method)!
		.params as [{ to: Address; data: Hex; value?: Hex }];
	expect(tx.to).toBe(mantleSepoliaTestnet.contracts.portal[sepolia.id].address);
	// mntValue and ethValue travel in the struct, never as msg.value.
	expect(tx.value).toBeUndefined();
	expect(tx.data.slice(0, 10)).toBe("0x2e71d4a4");
	const { nonce, sender, target, mntValue, ethValue, gasLimit, data } =
		withdrawal;
	expect(decodeFunctionData({ abi: finalizeAbi, data: tx.data }).args).toEqual([
		{ nonce, sender, target, mntValue, ethValue, gasLimit, data },
	]);
	// Exact calldata bytes, computed independently with `cast calldata`.
	expect(keccak256(tx.data)).toBe(
		"0x66c09df14cf2b770981f144e554689d3aa9b9158e0d59b62e4ef224eac409b97",
	);
}

test("finalizeWithdrawal: calldata", async () => {
	const { client, requests } = createL1Client();
	await finalizeWithdrawal(client, {
		account: accounts[0].address,
		targetChain: mantleSepoliaTestnet,
		withdrawal,
	});
	expectFinalizeCall(requests, "eth_sendTransaction");
});

test("estimateFinalizeWithdrawalGas: calldata", async () => {
	const { client, requests } = createL1Client();
	await estimateFinalizeWithdrawalGas(client, {
		account: accounts[0].address,
		targetChain: mantleSepoliaTestnet,
		withdrawal,
	});
	expectFinalizeCall(requests, "eth_estimateGas");
});
