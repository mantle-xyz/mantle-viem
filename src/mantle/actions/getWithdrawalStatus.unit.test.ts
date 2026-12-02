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
import { mantle } from "../chains/index.js";
import { ReceiptContainsNoWithdrawalsError } from "../errors/withdrawal.js";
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
