import {
	type Address,
	BaseError,
	type Chain,
	createClient,
	custom,
	decodeFunctionData,
	encodeErrorResult,
	encodeFunctionResult,
	type Hex,
	HttpRequestError,
	parseAbi,
} from "viem";
import { getTransactionReceipt } from "viem/actions";
import { mainnet, sepolia } from "viem/chains";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
	createFakeL1Client,
	networkFaults,
	oracleAddress,
} from "~test/src/fakeL1.js";
import {
	createFakeL1ClientWithBlocks,
	type FakeL1WithBlocks,
} from "~test/src/fakeL1Blocks.js";
import { legacyMntWithdrawalReceipt } from "~test/src/legacyWithdrawals.js";
import { createRecordingTransport } from "~test/src/recordingTransport.js";
import { twoWithdrawalsReceipt } from "~test/src/twoWithdrawalsReceipt.js";
import { portal2Abi } from "../abis.js";
import { mantle } from "../chains/index.js";
import {
	InvalidWithdrawalLogIndexError,
	ReceiptContainsNoWithdrawalsError,
} from "../errors/withdrawal.js";
import type { Withdrawal } from "../types/withdrawal.js";
import { buildMigratedWithdrawal } from "./buildMigratedWithdrawal.js";
import { getTimeToFinalize } from "./getTimeToFinalize.js";
import { getWithdrawalStatus } from "./getWithdrawalStatus.js";
import { waitToFinalize } from "./waitToFinalize.js";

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
	l1: Pick<
		FakeL1WithBlocks,
		"outputs" | "finalizationPeriodSeconds" | "latestBlocks"
	>,
	proven: { finalized: boolean } | undefined,
) {
	const l2 = createL2Client();
	const receipt = await getTransactionReceipt(l2, { hash: legacyTxHash });
	const withdrawal = await buildMigratedWithdrawal(l2, { legacyTxHash });

	// The portal only knows the rebuilt hash, so any other hash reads as unproven.
	const { client } = createFakeL1ClientWithBlocks({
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
	// [status, latest output L2 block, prove state, seconds from the prove to
	// the latest L1 block]
	["waiting-to-prove", L2_BLOCK - 1n, undefined, 0n],
	["ready-to-prove", L2_BLOCK, undefined, 0n],
	["waiting-to-finalize", L2_BLOCK, { finalized: false }, 60n],
	["ready-to-finalize", L2_BLOCK, { finalized: false }, PERIOD + 1n],
	["finalized", L2_BLOCK, { finalized: true }, PERIOD + 1n],
] as const)("%s", async (expected, latestOutputBlock, proven, elapsed) => {
	const status = await getMigratedStatus(
		{
			outputs: [{ l2BlockNumber: latestOutputBlock, timestamp: PROVEN_AT }],
			finalizationPeriodSeconds: PERIOD,
			latestBlocks: [PROVEN_AT + elapsed],
		},
		proven,
	);
	expect(status).toBe(expected);
});

// The latest L1 block two hours after the prove, with the latest output a day
// older than the prove: a hard-coded 12 h period fails the 1 h case, and
// counting from the output time fails the 12 h case.
test.each([
	["1 h", "ready-to-finalize", 3_600n],
	["12 h", "waiting-to-finalize", 43_200n],
] as const)(
	"%s finalization period from the oracle, 2 h after the prove: %s",
	async (_, expected, period) => {
		const status = await getMigratedStatus(
			{
				outputs: [{ l2BlockNumber: L2_BLOCK, timestamp: PROVEN_AT - 86_400n }],
				finalizationPeriodSeconds: period,
				latestBlocks: [PROVEN_AT + 7_200n],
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

async function setupTwoWithdrawals(
	latestBlock = PROVEN_AT + PERIOD + 1n,
	state: Partial<FakeL1WithBlocks> = {},
) {
	const { transport } = createRecordingTransport({
		eth_getTransactionReceipt: twoWithdrawalsReceipt,
	});
	const receipt = await getTransactionReceipt(
		createClient({ chain: mantle, transport }),
		{ hash: twoWithdrawalsReceipt.transactionHash },
	);
	// Each status is reachable only through its own hash: the first withdrawal
	// is ready to finalize (by default, the latest L1 block is past its period),
	// the second is finalized, and any other hash reads as "ready-to-prove".
	const { client, calls } = createFakeL1ClientWithBlocks({
		outputs: [{ l2BlockNumber: receipt.blockNumber, timestamp: PROVEN_AT }],
		submissionInterval: 1800n,
		l2BlockTime: 2n,
		finalizationPeriodSeconds: PERIOD,
		portalVersions: { [portalAddress.toLowerCase()]: PORTAL_VERSION },
		withdrawals: {
			[FIRST_WITHDRAWAL_HASH]: { provenTimestamp: PROVEN_AT },
			[SECOND_WITHDRAWAL_HASH]: { provenTimestamp: PROVEN_AT, finalized: true },
		},
		latestBlocks: [latestBlock],
		...state,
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
	return { calls, client, getStatus };
}

// The status turns "ready-to-finalize" exactly when getTimeToFinalize reaches
// 0 seconds and waitToFinalize returns without waiting: once the latest L1
// block is strictly past the deadline, whatever the local clock says.
test.each([
	// [case, status, latest L1 block and local clock relative to the deadline]
	[
		"L1 block 6 s before the deadline, local clock 6 s past it",
		"waiting-to-finalize",
		-6n,
		6n,
	],
	[
		"L1 block at the deadline, local clock 12 s past it",
		"waiting-to-finalize",
		0n,
		12n,
	],
	[
		"L1 block 1 s past the deadline, local clock 30 s before it",
		"ready-to-finalize",
		1n,
		-30n,
	],
] as const)(
	"%s: %s, in step with getTimeToFinalize and waitToFinalize",
	async (_, expected, block, local) => {
		const deadline = PROVEN_AT + PERIOD;
		vi.useFakeTimers({ toFake: ["Date", "setTimeout"] });
		vi.setSystemTime(Number(deadline + local) * 1000);
		const { client, getStatus } = await setupTwoWithdrawals(deadline + block);
		const parameters = {
			withdrawalHash: FIRST_WITHDRAWAL_HASH,
			l2OutputOracleAddress: oracleAddress,
			portalAddress,
		} as const;
		let returned = false;
		waitToFinalize(client, parameters).then(() => {
			returned = true;
		});
		await vi.advanceTimersByTimeAsync(0);

		const ready = expected === "ready-to-finalize";
		expect(await getStatus({})).toBe(expected);
		const { seconds } = await getTimeToFinalize(client, parameters);
		expect(seconds === 0).toBe(ready);
		expect(returned).toBe(ready);
	},
);

test("logIndex selects among the receipt's MessagePassed withdrawals", async () => {
	const { getStatus } = await setupTwoWithdrawals();
	expect(await getStatus({})).toBe("ready-to-finalize");
	expect(await getStatus({ logIndex: 0 })).toBe("ready-to-finalize");
	expect(await getStatus({ logIndex: 1 })).toBe("finalized");
});

test.each([
	-1,
	0.5,
	Number.NaN,
	Number.POSITIVE_INFINITY,
	Number.NEGATIVE_INFINITY,
	Number.MAX_SAFE_INTEGER,
	2,
])("logIndex %s throws before any L1 call", async (logIndex) => {
	const { calls, getStatus } = await setupTwoWithdrawals();
	const error = await getStatus({ logIndex }).catch((e) => e);
	expect(error).toBeInstanceOf(InvalidWithdrawalLogIndexError);
	expect(error.shortMessage).toBe(
		`Invalid logIndex ${logIndex}: the transaction receipt with hash "${twoWithdrawalsReceipt.transactionHash}" contains 2 withdrawal(s).`,
	);
	expect(calls).toEqual([]);
});

// `Number.isInteger(-0)` is true and `-0 < 0` is false, so -0 passes every
// guard and indexes as 0 instead of being rejected.
test("logIndex -0 selects the first withdrawal", async () => {
	const { getStatus } = await setupTwoWithdrawals();
	expect(await getStatus({ logIndex: -0 })).toBe("ready-to-finalize");
});

// JavaScript callers can pass any value. Used as array keys, "1" and 1n would
// pick the second withdrawal and "length" would return the count.
test.each([
	["1", "1 (string)"],
	["length", "length (string)"],
	["0", "0 (string)"],
	[1n, "1 (bigint)"],
	[null, "null (object)"],
	[true, "true (boolean)"],
	[{}, "[object Object] (object)"],
	[[], " (object)"],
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
	const { client, calls } = createFakeL1ClientWithBlocks({
		outputs: [{ l2BlockNumber: L2_BLOCK, timestamp: PROVEN_AT }],
		submissionInterval: 1800n,
		l2BlockTime: 2n,
		finalizationPeriodSeconds: PERIOD,
		portalVersions: { [portalAddress.toLowerCase()]: PORTAL_VERSION },
		latestBlocks: [PROVEN_AT],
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

// No Mantle network runs Portal v3+ yet (all run 1.7.0), so a fake portal
// answers these reads.
describe("Portal v3+: proof submitter reads", () => {
	type PortalCall = { functionName: string; args?: readonly unknown[] };
	// Proof submitter and the `checkWithdrawal` revert reason for its proof
	// (`undefined`: ready to finalize).
	type Proof = readonly [Address, string | undefined];

	// `MessagePassed.sender` of the receipt's first withdrawal: the L2 messenger,
	// which never proves on L1.
	const sender: Address = "0x4200000000000000000000000000000000000007";
	const firstProver: Address = "0x1111111111111111111111111111111111111111";
	const latestProver: Address = "0x2222222222222222222222222222222222222222";
	// Proven twice. The latest proof has not matured, so the withdrawal is
	// "waiting-to-finalize"; the first proof alone reads "ready-to-finalize".
	const twoProofs: readonly Proof[] = [
		[firstProver, undefined],
		[latestProver, "OptimismPortal: proven withdrawal has not matured yet"],
	];
	const rateLimited = new HttpRequestError({
		details: "Too Many Requests",
		status: 429,
		url: "https://rpc.example",
	});
	const networkError = new Error("socket hang up");

	const errorAbi = parseAbi(["error Error(string)", "error Panic(uint256)"]);
	// A revert as an EIP-1193 provider reports it (JSON-RPC error code 3).
	const reverted = (data: Hex) => ({
		code: 3,
		message: "execution reverted",
		data,
	});
	// The status read failed with `error`, possibly wrapped by viem.
	const causedBy = (error: unknown) => (thrown: unknown) =>
		thrown instanceof BaseError &&
		thrown.walk((cause) => cause === error) === error;

	async function getStatus(
		portal: {
			/** In proof order. */
			proofs: readonly Proof[];
			finalized?: boolean;
			/** The RPC throws `error` instead of answering `read`. */
			fail?: {
				read: "numProofSubmitters" | "proofSubmitters";
				error: unknown;
			};
		},
		calls: PortalCall[] = [],
	) {
		const { transport } = createRecordingTransport({
			eth_getTransactionReceipt: twoWithdrawalsReceipt,
		});
		const receipt = await getTransactionReceipt(
			createClient({ chain: mantle, transport }),
			{ hash: twoWithdrawalsReceipt.transactionHash },
		);

		const request = async ({ params }: { method: string; params?: any }) => {
			const [{ data }] = params as [{ data: Hex }];
			const { functionName, args } = decodeFunctionData({
				abi: portal2Abi,
				data,
			});
			calls.push({ functionName, args });
			if (functionName === portal.fail?.read) throw portal.fail.error;
			switch (functionName) {
				case "version":
					return encodeFunctionResult({
						abi: portal2Abi,
						functionName,
						result: "3.10.0",
					});
				case "finalizedWithdrawals":
					return encodeFunctionResult({
						abi: portal2Abi,
						functionName,
						result: portal.finalized ?? false,
					});
				case "numProofSubmitters":
					return encodeFunctionResult({
						abi: portal2Abi,
						functionName,
						result: BigInt(portal.proofs.length),
					});
				case "proofSubmitters": {
					const proof = portal.proofs[Number(args[1])];
					// Out of bounds on the submitters array: Solidity panics (0x32).
					if (!proof)
						throw reverted(
							encodeErrorResult({
								abi: errorAbi,
								errorName: "Panic",
								args: [0x32n],
							}),
						);
					return encodeFunctionResult({
						abi: portal2Abi,
						functionName,
						result: proof[0],
					});
				}
				case "checkWithdrawal": {
					const proof = portal.proofs.find(([address]) => address === args[1]);
					const reason = proof
						? proof[1]
						: "OptimismPortal: withdrawal has not been proven by proof submitter address yet";
					if (reason)
						throw reverted(
							encodeErrorResult({
								abi: errorAbi,
								errorName: "Error",
								args: [reason],
							}),
						);
					return "0x";
				}
				default:
					throw new Error(`fake portal: unsupported ${functionName}`);
			}
		};
		const client = createClient({
			chain: mainnet,
			transport: custom({ request }, { retryCount: 0 }),
		});
		return getWithdrawalStatus(client, {
			receipt,
			l2OutputOracleAddress: oracleAddress,
			portalAddress,
		});
	}

	test("no proof submitters: checks the sender without an index lookup", async () => {
		const calls: PortalCall[] = [];
		expect(await getStatus({ proofs: [] }, calls)).toBe("ready-to-prove");
		expect(calls).toContainEqual({
			functionName: "checkWithdrawal",
			args: [expect.anything(), sender],
		});
		expect(calls.map(({ functionName }) => functionName)).not.toContain(
			"proofSubmitters",
		);
	});

	test("several proof submitters: checks the latest one", async () => {
		expect(await getStatus({ proofs: twoProofs })).toBe("waiting-to-finalize");
	});

	test.each([
		["numProofSubmitters", "HTTP 429", rateLimited],
		["numProofSubmitters", "a network error", networkError],
		["proofSubmitters", "HTTP 429", rateLimited],
		["proofSubmitters", "a network error", networkError],
	] as const)("%s read fails with %s: throws", async (read, _, error) => {
		await expect(
			getStatus({ proofs: twoProofs, fail: { read, error } }),
		).rejects.toSatisfy(causedBy(error));
	});

	// A portal without `numProofSubmitters` reverts. Index 0 is read instead,
	// which also reverts (out of bounds) when nobody proved the withdrawal.
	test.each([
		["proven", [[firstProver, undefined]], "ready-to-finalize"],
		["unproven", [], "ready-to-prove"],
	] as const)(
		"numProofSubmitters reverts, %s: falls back",
		async (_, proofs, expected) => {
			const fail = {
				read: "numProofSubmitters",
				error: reverted("0x"),
			} as const;
			expect(await getStatus({ proofs, fail })).toBe(expected);
		},
	);

	test.each(["numProofSubmitters", "proofSubmitters"] as const)(
		"finalized, %s read fails: finalized",
		async (read) => {
			const fail = { read, error: rateLimited };
			expect(
				await getStatus({ proofs: twoProofs, finalized: true, fail }),
			).toBe("finalized");
		},
	);
});
// `logIndex = 0` is a destructuring default, so it only fires for `undefined`.
// An explicit `null` survives into the `withdrawals.length === 0 && logIndex
// === 0` guard, fails it, and is then rejected by `Number.isInteger`: the
// migrated withdrawal throws even though `withdrawal` was supplied, and the
// message sends the caller looking for a log index they never set.
test("logIndex null defeats the `withdrawal` fallback that undefined allows", async () => {
	const l2 = createL2Client();
	const receipt = await getTransactionReceipt(l2, { hash: legacyTxHash });
	const withdrawal = await buildMigratedWithdrawal(l2, { legacyTxHash });
	// `getTimeToFinalize` now reads the latest L1 block, so the stub must answer
	// `eth_getBlockByNumber` as well.
	const { client, calls } = createFakeL1ClientWithBlocks({
		outputs: [{ l2BlockNumber: L2_BLOCK, timestamp: PROVEN_AT }],
		submissionInterval: 1800n,
		l2BlockTime: 2n,
		finalizationPeriodSeconds: PERIOD,
		portalVersions: { [portalAddress.toLowerCase()]: PORTAL_VERSION },
		latestBlocks: [PROVEN_AT + PERIOD + 1n],
	});
	const getStatus = (logIndex: number | null | undefined) =>
		getWithdrawalStatus(client, {
			receipt,
			withdrawal,
			logIndex: logIndex as number | undefined,
			l2OutputOracleAddress: oracleAddress,
			portalAddress,
		});

	expect(await getStatus(undefined)).toBe("ready-to-prove");
	const callsAfterUndefined = calls.length;

	const error = await getStatus(null).catch((e) => e);
	expect(error).toBeInstanceOf(InvalidWithdrawalLogIndexError);
	expect(error.shortMessage).toBe(
		`Invalid logIndex null (object): the transaction receipt with hash "${legacyTxHash}" contains 0 withdrawal(s).`,
	);
	expect(calls).toHaveLength(callsAfterUndefined);
});

const PORTAL_A: Address = "0x00000000000000000000000000000000000000a1";
const PORTAL_B: Address = "0x00000000000000000000000000000000000000b2";

// Object keys that look like array indices iterate in ascending numeric order,
// so `Object.values(portal)[0]` is the lowest chain id regardless of the order
// the settlement chains are written in.
const twoSettlementChains = {
	...mantle,
	contracts: {
		...mantle.contracts,
		portal: {
			[sepolia.id]: { address: PORTAL_B },
			[mainnet.id]: { address: PORTAL_A },
		},
	},
};

/** The portal the version read actually went to, whatever happens after it. */
async function portalReadBy(
	clientChain: Chain | null,
	parameters: Record<string, unknown>,
) {
	const l2 = createL2Client();
	const receipt = await getTransactionReceipt(l2, { hash: legacyTxHash });
	const withdrawal = await buildMigratedWithdrawal(l2, { legacyTxHash });
	const { client, calls } = createFakeL1Client(
		{
			outputs: [{ l2BlockNumber: L2_BLOCK, timestamp: PROVEN_AT }],
			submissionInterval: 1800n,
			l2BlockTime: 2n,
			finalizationPeriodSeconds: PERIOD,
			portalVersions: {
				[PORTAL_A.toLowerCase()]: PORTAL_VERSION,
				[PORTAL_B.toLowerCase()]: PORTAL_VERSION,
			},
		},
		{ chain: clientChain },
	);
	// `version()` is read before anything else; the oracle reads that follow are
	// not configured here and are allowed to reject.
	await getWithdrawalStatus(client, {
		receipt,
		withdrawal,
		...parameters,
	} as never).catch(() => {});
	return calls.find((call) => call.functionName === "version")?.to;
}

test("portalAddress wins over the target chain's portal", async () => {
	const to = await portalReadBy(mainnet, {
		portalAddress: PORTAL_B,
		l2OutputOracleAddress: oracleAddress,
		targetChain: twoSettlementChains,
	});
	expect(to).toBe(PORTAL_B);
});

test("without portalAddress, the client's chain id selects the portal", async () => {
	const to = await portalReadBy(sepolia, { targetChain: twoSettlementChains });
	expect(to).toBe(PORTAL_B);
});

test("without a client chain, the lowest settlement chain id is used", async () => {
	const to = await portalReadBy(null, { targetChain: twoSettlementChains });
	expect(to).toBe(PORTAL_A);
});

// Every L1 read the < v3 path makes, one at a time. `latestOutputIndex`,
// `L2_BLOCK_TIME` and `SUBMISSION_INTERVAL` are left out: they are read by
// getTimeToNextL2Output, which has its own tests.
const LEGACY_READ_POINTS = [
	"version",
	"getL2Output",
	"provenWithdrawals",
	"finalizedWithdrawals",
	"FINALIZATION_PERIOD_SECONDS",
] as const;

const faultRounds = LEGACY_READ_POINTS.flatMap((functionName) =>
	networkFaults.map(
		([label, makeError]) => [functionName, label, makeError] as const,
	),
);

test.each(faultRounds)(
	"legacy portal: %s failing with %s rejects instead of resolving",
	async (functionName, _, makeError) => {
		const healthy = await setupTwoWithdrawals();
		expect(await healthy.getStatus({})).toBe("ready-to-finalize");

		const { getStatus } = await setupTwoWithdrawals(undefined, {
			faults: { [functionName]: makeError() },
		});
		const result = await getStatus({}).catch((error) => error);

		// The < v3 path narrows only two getL2Output failures to
		// "waiting-to-prove": LatestL2OutputNotReadyError and the oracle's own
		// "L2OutputOracle: cannot get output ..." revert. A transport failure is
		// neither, so a withdrawal that is ready to finalize must never come back
		// as an earlier status.
		expect(result).toBeInstanceOf(Error);
	},
);
