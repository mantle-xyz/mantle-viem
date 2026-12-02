import { createClient } from "viem";
import { getTransactionReceipt } from "viem/actions";
import { mainnet } from "viem/chains";
import { afterEach, expect, test, vi } from "vitest";
import { createFakeL1Client, oracleAddress } from "~test/src/fakeL1.js";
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
	const l2 = createL2Client();
	const receipt = await getTransactionReceipt(l2, { hash: legacyTxHash });
	const withdrawal = await buildMigratedWithdrawal(l2, { legacyTxHash });

	// The portal only knows the rebuilt hash, so any other hash reads as unproven.
	const { client } = createFakeL1Client({
		outputs: [{ l2BlockNumber: latestOutputBlock, timestamp: PROVEN_AT }],
		submissionInterval: 1800n,
		l2BlockTime: 2n,
		portalVersions: { [portalAddress.toLowerCase()]: PORTAL_VERSION },
		finalizationPeriodSeconds: PERIOD,
		withdrawals: proven && {
			[withdrawal.withdrawalHash]: { provenTimestamp: PROVEN_AT, ...proven },
		},
	});

	const status = await getWithdrawalStatus(client, {
		receipt,
		withdrawal,
		l2OutputOracleAddress: oracleAddress,
		portalAddress,
	});
	expect(status).toBe(expected);
});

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
