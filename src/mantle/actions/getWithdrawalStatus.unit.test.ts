import { createClient } from "viem";
import { getTransactionReceipt } from "viem/actions";
import { mainnet } from "viem/chains";
import { afterEach, expect, test, vi } from "vitest";
import {
	createFakeL1Client,
	type FakeL1,
	oracleAddress,
} from "~test/src/fakeL1.js";
import { legacyMntWithdrawalReceipt } from "~test/src/legacyWithdrawals.js";
import { createRecordingTransport } from "~test/src/recordingTransport.js";
import { twoWithdrawalsReceipt } from "~test/src/twoWithdrawalsReceipt.js";
import { mantle } from "../chains/index.js";
import {
	InvalidWithdrawalLogIndexError,
	ReceiptContainsNoWithdrawalsError,
} from "../errors/withdrawal.js";
import type { Withdrawal } from "../types/withdrawal.js";
import { buildMigratedWithdrawal } from "./buildMigratedWithdrawal.js";
import { getWithdrawalStatus } from "./getWithdrawalStatus.js";

// A migrated (pre-Tectonic) withdrawal: its receipt has no `MessagePassed` log,
// so the caller rebuilds it with buildMigratedWithdrawal and passes it in.
const legacyTxHash = legacyMntWithdrawalReceipt.transactionHash;
const L2_BLOCK = 47_460_215n; // the receipt's block
const PROVEN_AT = 1_700_000_000n;
// Mantle mainnet values: portal `version()` and L2OutputOracle
// `FINALIZATION_PERIOD_SECONDS` (12 hours).
const PORTAL_VERSION = "1.7.0";
const PERIOD = 43_200n;
const portalAddress = mantle.contracts.portal[mainnet.id].address;

function createL2Client() {
	const { transport } = createRecordingTransport({
		eth_getTransactionReceipt: legacyMntWithdrawalReceipt,
	});
	return createClient({ chain: mantle, transport });
}

async function getMigratedStatus(
	l1: Pick<FakeL1, "outputs" | "finalizationPeriodSeconds">,
	proven: { finalized: boolean } | undefined,
) {
	const l2 = createL2Client();
	const receipt = await getTransactionReceipt(l2, { hash: legacyTxHash });
	const withdrawal = await buildMigratedWithdrawal(l2, { legacyTxHash });

	// The portal only knows the rebuilt hash, so any other hash reads as unproven.
	const { client } = createFakeL1Client({
		...l1,
		submissionInterval: 1800n,
		l2BlockTime: 2n,
		portalVersions: { [portalAddress.toLowerCase()]: PORTAL_VERSION },
		withdrawals: proven && {
			[withdrawal.withdrawalHash]: { provenTimestamp: PROVEN_AT, ...proven },
		},
	});

	return getWithdrawalStatus(client, {
		receipt,
		withdrawal,
		l2OutputOracleAddress: oracleAddress,
		portalAddress,
	});
}

afterEach(() => {
	vi.useRealTimers();
});

test.each([
	// [status, latest output L2 block, prove state, seconds since the prove]
	["waiting-to-prove", L2_BLOCK - 1n, undefined, 0n],
	["ready-to-prove", L2_BLOCK, undefined, 0n],
	["waiting-to-finalize", L2_BLOCK, { finalized: false }, 60n],
	["ready-to-finalize", L2_BLOCK, { finalized: false }, PERIOD + 1n],
	["finalized", L2_BLOCK, { finalized: true }, PERIOD + 1n],
] as const)("%s", async (expected, latestOutputBlock, proven, elapsed) => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(Number(PROVEN_AT + elapsed) * 1000);
	const status = await getMigratedStatus(
		{
			outputs: [{ l2BlockNumber: latestOutputBlock, timestamp: PROVEN_AT }],
			finalizationPeriodSeconds: PERIOD,
		},
		proven,
	);
	expect(status).toBe(expected);
});

// Two hours after the prove, with the latest output a day older than the
// prove: a hard-coded 12 h period fails the 1 h case, and counting from the
// output time fails the 12 h case.
test.each([
	["1 h", "ready-to-finalize", 3_600n],
	["12 h", "waiting-to-finalize", 43_200n],
] as const)(
	"%s finalization period from the oracle, 2 h after the prove: %s",
	async (_, expected, period) => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(Number(PROVEN_AT + 7_200n) * 1000);
		const status = await getMigratedStatus(
			{
				outputs: [{ l2BlockNumber: L2_BLOCK, timestamp: PROVEN_AT - 86_400n }],
				finalizationPeriodSeconds: period,
			},
			{ finalized: false },
		);
		expect(status).toBe(expected);
	},
);

test("without `withdrawal`, a receipt with no MessagePassed log throws", async () => {
	const receipt = await getTransactionReceipt(createL2Client(), {
		hash: legacyTxHash,
	});
	const { client } = createFakeL1Client({
		outputs: [],
		submissionInterval: 1n,
		l2BlockTime: 1n,
	});

	await expect(
		getWithdrawalStatus(client, {
			receipt,
			l2OutputOracleAddress: oracleAddress,
			portalAddress,
		}),
	).rejects.toThrowError(ReceiptContainsNoWithdrawalsError);
});

// The withdrawals of `twoWithdrawalsReceipt`, in log order. Hashes recomputed
// with `cast keccak` over abi.encode(nonce, sender, target, mntValue, ethValue,
// gasLimit, data) of each `MessagePassed` log.
const FIRST_WITHDRAWAL_HASH =
	"0xd768132a0f682088483af577b9f597cf70d908fb40c6dbb13c10f3b10e15a3e5"; // 65 MNT
const SECOND_WITHDRAWAL_HASH =
	"0x8700439205c0f27ea2f3539fd2a567d13bab44dd77eb92cd72cf04387848e759"; // 0.15616 ETH

async function setupTwoWithdrawals() {
	const { transport } = createRecordingTransport({
		eth_getTransactionReceipt: twoWithdrawalsReceipt,
	});
	const receipt = await getTransactionReceipt(
		createClient({ chain: mantle, transport }),
		{ hash: twoWithdrawalsReceipt.transactionHash },
	);
	// Each status is reachable only through its own hash: the first withdrawal
	// is ready to finalize (proven in 2023, so its period has passed), the
	// second is finalized, and any other hash reads as "ready-to-prove".
	const { client, calls } = createFakeL1Client({
		outputs: [{ l2BlockNumber: receipt.blockNumber, timestamp: PROVEN_AT }],
		submissionInterval: 1800n,
		l2BlockTime: 2n,
		finalizationPeriodSeconds: PERIOD,
		portalVersions: { [portalAddress.toLowerCase()]: PORTAL_VERSION },
		withdrawals: {
			[FIRST_WITHDRAWAL_HASH]: { provenTimestamp: PROVEN_AT },
			[SECOND_WITHDRAWAL_HASH]: { provenTimestamp: PROVEN_AT, finalized: true },
		},
	});
	const getStatus = (parameters: {
		logIndex?: number;
		withdrawal?: Withdrawal;
	}) =>
		getWithdrawalStatus(client, {
			receipt,
			l2OutputOracleAddress: oracleAddress,
			portalAddress,
			...parameters,
		});
	return { calls, getStatus };
}

test("logIndex selects among the receipt's MessagePassed withdrawals", async () => {
	const { getStatus } = await setupTwoWithdrawals();
	expect(await getStatus({})).toBe("ready-to-finalize");
	expect(await getStatus({ logIndex: 0 })).toBe("ready-to-finalize");
	expect(await getStatus({ logIndex: 1 })).toBe("finalized");
});

test.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 2])(
	"logIndex %s throws before any L1 call",
	async (logIndex) => {
		const { calls, getStatus } = await setupTwoWithdrawals();
		const error = await getStatus({ logIndex }).catch((e) => e);
		expect(error).toBeInstanceOf(InvalidWithdrawalLogIndexError);
		expect(error.shortMessage).toBe(
			`Invalid logIndex ${logIndex}: the transaction receipt with hash "${twoWithdrawalsReceipt.transactionHash}" contains 2 withdrawal(s).`,
		);
		expect(calls).toEqual([]);
	},
);

// JavaScript callers can pass any value. Used as array keys, "1" and 1n would
// pick the second withdrawal and "length" would return the count.
test.each([
	["1", "1 (string)"],
	["length", "length (string)"],
	[1n, "1 (bigint)"],
])(
	"non-number logIndex %s throws before any L1 call",
	async (logIndex, shown) => {
		const { calls, getStatus } = await setupTwoWithdrawals();
		const error = await getStatus({
			logIndex: logIndex as unknown as number,
		}).catch((e) => e);
		expect(error).toBeInstanceOf(InvalidWithdrawalLogIndexError);
		expect(error.shortMessage).toBe(
			`Invalid logIndex ${shown}: the transaction receipt with hash "${twoWithdrawalsReceipt.transactionHash}" contains 2 withdrawal(s).`,
		);
		expect(calls).toEqual([]);
	},
);

test("`withdrawal` is ignored when the receipt has MessagePassed events", async () => {
	const { calls, getStatus } = await setupTwoWithdrawals();
	// Unproven on the fake L1: checking it would read "ready-to-prove".
	const withdrawal = await buildMigratedWithdrawal(createL2Client(), {
		legacyTxHash,
	});

	await expect(getStatus({ logIndex: 2, withdrawal })).rejects.toThrowError(
		InvalidWithdrawalLogIndexError,
	);
	expect(calls).toEqual([]);
	expect(await getStatus({ withdrawal })).toBe("ready-to-finalize");
});

test("without MessagePassed events, only logIndex 0 uses `withdrawal`", async () => {
	const l2 = createL2Client();
	const receipt = await getTransactionReceipt(l2, { hash: legacyTxHash });
	const withdrawal = await buildMigratedWithdrawal(l2, { legacyTxHash });
	const { client, calls } = createFakeL1Client({
		outputs: [{ l2BlockNumber: L2_BLOCK, timestamp: PROVEN_AT }],
		submissionInterval: 1800n,
		l2BlockTime: 2n,
		finalizationPeriodSeconds: PERIOD,
		portalVersions: { [portalAddress.toLowerCase()]: PORTAL_VERSION },
	});
	const getStatus = (logIndex: number) =>
		getWithdrawalStatus(client, {
			receipt,
			withdrawal,
			logIndex,
			l2OutputOracleAddress: oracleAddress,
			portalAddress,
		});

	const error = await getStatus(1).catch((e) => e);
	expect(error).toBeInstanceOf(InvalidWithdrawalLogIndexError);
	expect(error.shortMessage).toBe(
		`Invalid logIndex 1: the transaction receipt with hash "${legacyTxHash}" contains 0 withdrawal(s).`,
	);
	expect(calls).toEqual([]);
	expect(await getStatus(0)).toBe("ready-to-prove");
});
