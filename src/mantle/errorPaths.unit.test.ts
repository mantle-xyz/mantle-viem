import { createClient, custom } from "viem";
import { getTransactionReceipt } from "viem/actions";
import { mainnet } from "viem/chains";
import { expect, test } from "vitest";
import { createFakeL1ClientWithBlocks } from "~test/src/fakeL1Blocks.js";
import { oracleAddress } from "~test/src/fakeL1.js";
import { legacyMntWithdrawalReceipt } from "~test/src/legacyWithdrawals.js";
import { createRecordingTransport } from "~test/src/recordingTransport.js";
import { twoWithdrawalsReceipt } from "~test/src/twoWithdrawalsReceipt.js";
import { buildMigratedWithdrawal } from "./actions/buildMigratedWithdrawal.js";
import { getL2Output } from "./actions/getL2Output.js";
import { getWithdrawalStatus } from "./actions/getWithdrawalStatus.js";
import { waitToProve } from "./actions/waitToProve.js";
import { mantle } from "./chains/index.js";
import {
	InvalidWithdrawalLogIndexError,
	L1CrossDomainMessengerNotFoundError,
	LatestL2OutputNotReadyError,
	MultipleLegacyWithdrawalsError,
	ReceiptContainsNoWithdrawalsError,
} from "./errors/withdrawal.js";

// Every error this package declares should be reachable, and each one should
// come from the condition its message describes. A wrong error class sends the
// caller looking in the wrong place; an unreachable one is dead weight that
// still shows up in the exported surface.

const portalAddress = mantle.contracts.portal[mainnet.id].address;

async function receiptWithTwoWithdrawals() {
	const { transport } = createRecordingTransport({
		eth_getTransactionReceipt: twoWithdrawalsReceipt,
	});
	return getTransactionReceipt(createClient({ chain: mantle, transport }), {
		hash: twoWithdrawalsReceipt.transactionHash,
	});
}

function l1Client(latestBlock = 2_000_000_000n) {
	const { client } = createFakeL1ClientWithBlocks({
		outputs: [{ l2BlockNumber: 1n, timestamp: 1_000_000_000n }],
		submissionInterval: 1800n,
		l2BlockTime: 2n,
		finalizationPeriodSeconds: 604_800n,
		portalVersions: { [portalAddress.toLowerCase()]: "1.7.0" },
		latestBlocks: [latestBlock],
	});
	return client;
}

test("waitToProve: a receipt without MessagePassed logs", async () => {
	const receipt = { ...(await receiptWithTwoWithdrawals()), logs: [] };
	await expect(
		waitToProve(l1Client(), {
			receipt,
			l2OutputOracleAddress: oracleAddress,
			portalAddress,
		}),
	).rejects.toBeInstanceOf(ReceiptContainsNoWithdrawalsError);
});

test("getWithdrawalStatus: no MessagePassed logs and no `withdrawal`", async () => {
	const receipt = { ...(await receiptWithTwoWithdrawals()), logs: [] };
	await expect(
		getWithdrawalStatus(l1Client(), {
			receipt,
			l2OutputOracleAddress: oracleAddress,
			portalAddress,
		}),
	).rejects.toBeInstanceOf(ReceiptContainsNoWithdrawalsError);
});

test.each([
	["out of range", 5],
	["negative", -1],
	["not an integer", 1.5],
	["a string", "0"],
	["a bigint", 1n],
	["null", null],
])("getWithdrawalStatus: logIndex %s", async (_, logIndex) => {
	const receipt = await receiptWithTwoWithdrawals();
	await expect(
		getWithdrawalStatus(l1Client(), {
			receipt,
			logIndex: logIndex as number,
			l2OutputOracleAddress: oracleAddress,
			portalAddress,
		}),
	).rejects.toBeInstanceOf(InvalidWithdrawalLogIndexError);
});

test("getL2Output: the latest output does not cover the block yet", async () => {
	await expect(
		getL2Output(l1Client(), {
			l2BlockNumber: 999_999_999n,
			l2OutputOracleAddress: oracleAddress,
		}),
	).rejects.toBeInstanceOf(LatestL2OutputNotReadyError);
});

/**
 * An L2 client that answers one receipt, for buildMigratedWithdrawal.
 * @param logs the receipt's logs
 * @param chain the chain the client reports, which carries the messenger address
 */
function l2ClientReturning(logs: readonly unknown[], chain = mantle) {
	return createClient({
		chain,
		transport: custom({
			async request({ method }) {
				if (method === "eth_getTransactionReceipt")
					return { ...legacyMntWithdrawalReceipt, logs };
				if (method === "eth_chainId") return `0x${chain.id.toString(16)}`;
				throw new Error(`unexpected ${method}`);
			},
		}),
	});
}

test("buildMigratedWithdrawal: the chain has no L1CrossDomainMessenger", async () => {
	const withoutContracts = {
		...mantle,
		contracts: {},
	} as unknown as typeof mantle;
	await expect(
		buildMigratedWithdrawal(l2ClientReturning([], withoutContracts), {
			legacyTxHash: legacyMntWithdrawalReceipt.transactionHash,
		}),
	).rejects.toBeInstanceOf(L1CrossDomainMessengerNotFoundError);
});

test("buildMigratedWithdrawal: the receipt has no SentMessage log", async () => {
	await expect(
		buildMigratedWithdrawal(l2ClientReturning([]), {
			legacyTxHash: legacyMntWithdrawalReceipt.transactionHash,
		}),
	).rejects.toBeInstanceOf(ReceiptContainsNoWithdrawalsError);
});

test("buildMigratedWithdrawal: the receipt has two SentMessage logs", async () => {
	const [sentMessage] = legacyMntWithdrawalReceipt.logs.filter(
		(log) =>
			log.address.toLowerCase() ===
			"0x4200000000000000000000000000000000000007",
	);
	await expect(
		buildMigratedWithdrawal(l2ClientReturning([sentMessage, sentMessage]), {
			legacyTxHash: legacyMntWithdrawalReceipt.transactionHash,
		}),
	).rejects.toBeInstanceOf(MultipleLegacyWithdrawalsError);
});
