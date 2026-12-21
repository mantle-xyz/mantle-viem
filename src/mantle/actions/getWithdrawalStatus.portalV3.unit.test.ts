import { type Address, createClient } from "viem";
import { getTransactionReceipt } from "viem/actions";
import { mainnet } from "viem/chains";
import { expect, test } from "vitest";
import {
	createFakeL1Client,
	type FakeL1,
	networkFaults,
	oracleAddress,
} from "~test/src/fakeL1.js";
import { createRecordingTransport } from "~test/src/recordingTransport.js";
import { twoWithdrawalsReceipt } from "~test/src/twoWithdrawalsReceipt.js";
import { mantle } from "../chains/index.js";
import { getWithdrawals } from "../utils/getWithdrawals.js";
import { getWithdrawalStatus } from "./getWithdrawalStatus.js";

// No real Mantle chain reports a portal major >= 3, so everything below this
// line is reachable only against a fake portal. The fake answers the
// `portal2Abi` getters by its own convention, which is not a substitute for
// the deployed contract: these tests pin the SDK's branching, not the
// contract's behaviour.
const PORTAL_VERSION_V3 = "3.10.0";
const PROVER: Address = "0x00000000000000000000000000000000000000f1";
const portalAddress = mantle.contracts.portal[mainnet.id].address;

async function setup(state: Partial<FakeL1> = {}) {
	const { transport } = createRecordingTransport({
		eth_getTransactionReceipt: twoWithdrawalsReceipt,
	});
	const receipt = await getTransactionReceipt(
		createClient({ chain: mantle, transport }),
		{ hash: twoWithdrawalsReceipt.transactionHash },
	);
	const { client, calls } = createFakeL1Client({
		outputs: [
			{ l2BlockNumber: receipt.blockNumber, timestamp: 1_700_000_000n },
		],
		submissionInterval: 1800n,
		l2BlockTime: 2n,
		finalizationPeriodSeconds: 43_200n,
		portalVersions: { [portalAddress.toLowerCase()]: PORTAL_VERSION_V3 },
		...state,
	});
	return {
		calls,
		withdrawalHash: getWithdrawals(receipt)[0]!.withdrawalHash,
		status: () =>
			getWithdrawalStatus(client, {
				receipt,
				l2OutputOracleAddress: oracleAddress,
				portalAddress,
			}),
	};
}

const PROVEN_BY_PROVER = {
	numProofSubmitters: 1n,
	proofSubmitter: PROVER,
	provenBy: PROVER,
} as const;

test("portal v3: finalizedWithdrawals short-circuits to finalized", async () => {
	const { withdrawalHash } = await setup();
	const { status } = await setup({
		withdrawals: { [withdrawalHash]: { provenTimestamp: 1n, finalized: true } },
		// Even a reverting `checkWithdrawal` is outranked by the finalized flag.
		portalV3: { checkWithdrawal: { revertReason: "OptimismPortal: unused" } },
	});
	expect(await status()).toBe("finalized");
});

test("portal v3: a successful checkWithdrawal reads as ready-to-finalize", async () => {
	const { status } = await setup({ portalV3: {} });
	expect(await status()).toBe("ready-to-finalize");
});

test.each([
	["OptimismPortal: invalid game type", "ready-to-prove"],
	["OptimismPortal: withdrawal has not been proven yet", "ready-to-prove"],
	[
		"OptimismPortal: withdrawal has not been proven by proof submitter address yet",
		"ready-to-prove",
	],
	[
		"OptimismPortal: proven withdrawal has not matured yet",
		"waiting-to-finalize",
	],
	[
		"OptimismPortal: output proposal has not been finalized yet",
		"waiting-to-finalize",
	],
	["OptimismPortal: output proposal in air-gap", "waiting-to-finalize"],
] as const)("portal v3: %s maps to %s", async (revertReason, expected) => {
	const { status } = await setup({
		portalV3: { checkWithdrawal: { revertReason } },
	});
	expect(await status()).toBe(expected);
});

test("portal v3: the InvalidGameType custom error maps to ready-to-prove", async () => {
	const { status } = await setup({
		portalV3: { checkWithdrawal: { errorName: "InvalidGameType" } },
	});
	expect(await status()).toBe("ready-to-prove");
});

test("portal v3: an unrecognised revert reason is rethrown, not mapped", async () => {
	const { status } = await setup({
		portalV3: { checkWithdrawal: { revertReason: "OptimismPortal: paused" } },
	});
	await expect(status()).rejects.toThrowError(/OptimismPortal: paused/);
});

test.each(networkFaults)(
	"portal v3: %s on numProofSubmitters propagates instead of defaulting",
	async (_, makeError) => {
		const { status } = await setup({
			portalV3: PROVEN_BY_PROVER,
			faults: { numProofSubmitters: makeError() },
		});
		// `fallbackIfReverted` only swallows a revert; a transport failure must
		// reach the caller rather than be guessed away as a submitter count.
		await expect(status()).rejects.toThrowError();
	},
);

test.each(networkFaults)(
	"portal v3: %s on proofSubmitters propagates instead of downgrading",
	async (_, makeError) => {
		const healthy = await setup({ portalV3: PROVEN_BY_PROVER });
		expect(await healthy.status()).toBe("ready-to-finalize");

		const { status } = await setup({
			portalV3: PROVEN_BY_PROVER,
			faults: { proofSubmitters: makeError() },
		});
		// Before the fix this read back as "ready-to-prove": a proven withdrawal
		// looked unproven because the network error became a wrong submitter.
		await expect(status()).rejects.toThrowError();
	},
);

test.each(networkFaults)(
	"portal v3: already finalized, %s on proofSubmitters still reads finalized",
	async (_, makeError) => {
		const { withdrawalHash } = await setup();
		const { status } = await setup({
			portalV3: PROVEN_BY_PROVER,
			withdrawals: {
				[withdrawalHash]: { provenTimestamp: 1n, finalized: true },
			},
			faults: { proofSubmitters: makeError() },
		});
		// The finalized flag is read concurrently with the submitter, so a
		// failing submitter read no longer matters once it is set.
		expect(await status()).toBe("finalized");
	},
);

test("portal v3: numProofSubmitters 0 reports the withdrawal as unproven", async () => {
	const { status } = await setup({
		portalV3: { ...PROVEN_BY_PROVER, numProofSubmitters: 0n },
	});
	// Zero submitters is a legitimate unproven state, so "ready-to-prove" is the
	// correct answer here even though the index underflow is swallowed.
	expect(await status()).toBe("ready-to-prove");
});
