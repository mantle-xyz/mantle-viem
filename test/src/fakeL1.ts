/* c8 ignore start */
// Offline fake L1 used by `*.unit.test.ts`: answers `eth_call` for the
// L2OutputOracle (directly and through Multicall3 `aggregate3`), for the
// portal `version()`, `provenWithdrawals` and `finalizedWithdrawals` getters,
// and for the Portal >= v3 (`portal2Abi`) reads. No network, no anvil, no
// viem retries.

import {
	type Address,
	type Chain,
	createClient,
	custom,
	decodeFunctionData,
	encodeAbiParameters,
	encodeErrorResult,
	encodeFunctionResult,
	type Hex,
	multicall3Abi,
	RawContractError,
	type TransactionReceipt,
	zeroAddress,
	zeroHash,
} from "viem";
import { mainnet } from "viem/chains";
import {
	l2OutputOracleAbi,
	portal2Abi,
	portalAbi,
} from "../../src/mantle/abis.js";

export const oracleAddress: Address =
	"0x0000000000000000000000000000000000000a01";

export type FakeOutput = {
	l2BlockNumber: bigint;
	/** L1 timestamp (seconds) of the output proposal. */
	timestamp: bigint;
};

export type FakeL1 = {
	/** Committed outputs; the last entry is the latest output. */
	outputs: FakeOutput[];
	submissionInterval: bigint;
	l2BlockTime: bigint;
	/** Portal `version()` result keyed by lower-cased portal address. */
	portalVersions?: Record<string, string> | undefined;
	/** Throws instead of answering portal calls. */
	portalError?: Error | undefined;
	/** L2OutputOracle `FINALIZATION_PERIOD_SECONDS`. */
	finalizationPeriodSeconds?: bigint | undefined;
	/** Proven withdrawals keyed by withdrawal hash; other hashes are unproven. */
	withdrawals?:
		| Record<Hex, { provenTimestamp: bigint; finalized?: boolean | undefined }>
		| undefined;
	/**
	 * Portal >= v3 reads (`portal2Abi`). Only reached when `portalVersions`
	 * reports a major >= 3, which no real Mantle chain does yet.
	 */
	portalV3?: FakePortalV3 | undefined;
	/**
	 * Throws instead of answering the named getter, so a single read point can
	 * be made to fail while the others stay healthy. Keyed by function name.
	 */
	faults?: Record<string, Error> | undefined;
};

export type FakePortalV3 = {
	numProofSubmitters?: bigint | undefined;
	/** Returned for any `proofSubmitters` index. */
	proofSubmitter?: Address | undefined;
	/**
	 * The address that actually proved the withdrawal. When set,
	 * `checkWithdrawal` only succeeds for that submitter and otherwise reverts
	 * the way the real portal does.
	 */
	provenBy?: Address | undefined;
	/**
	 * How `checkWithdrawal` answers. Absent means it returns successfully, which
	 * the action reads as "ready-to-finalize".
	 */
	checkWithdrawal?:
		| { revertReason: string }
		| { errorName: "InvalidGameType" }
		| undefined;
};

export type RpcCall = { to: Address; functionName: string };

/**
 * Stand-ins for the transport-level failures a flaky endpoint produces. The
 * fake throws them in place of answering a read; they do not reproduce how a
 * real HTTP transport surfaces these conditions.
 */
export const networkFaults = [
	[
		"connection timeout",
		() => new Error("The request took too long to respond."),
	],
	["HTTP 429", () => new Error("HTTP request failed. Status: 429")],
	["connection reset", () => new Error("socket hang up (ECONNRESET)")],
	["malformed JSON", () => new SyntaxError("Unexpected token < in JSON")],
] as const;

function encodeOutputs(
	abi: readonly { type: string; name?: string; outputs?: readonly unknown[] }[],
	functionName: string,
	value: unknown,
): Hex {
	const item = abi.find(
		(x) => x.type === "function" && x.name === functionName,
	);
	if (!item?.outputs) throw new Error(`unknown function ${functionName}`);
	return encodeAbiParameters(item.outputs as any, [value] as any);
}

// Solidity's builtin `Error(string)` revert, for `checkWithdrawal` reasons.
const errorStringAbi = [
	{ type: "error", name: "Error", inputs: [{ type: "string", name: "" }] },
] as const;

function revert(reason: string) {
	return new RawContractError({
		data: encodeErrorResult({
			abi: errorStringAbi,
			errorName: "Error",
			args: [reason],
		}),
	});
}

function decodePortalCall(data: Hex) {
	// `portalAbi` first: `version`, `provenWithdrawals` and
	// `finalizedWithdrawals` exist in both ABIs and the < v3 path encodes its
	// results from `portalAbi`.
	try {
		return { abi: portalAbi, ...decodeFunctionData({ abi: portalAbi, data }) };
	} catch {
		return {
			abi: portal2Abi,
			...decodeFunctionData({ abi: portal2Abi, data }),
		};
	}
}

function answer(state: FakeL1, to: Address, data: Hex, calls: RpcCall[]): Hex {
	if (to.toLowerCase() === oracleAddress) {
		const { functionName, args } = decodeFunctionData({
			abi: l2OutputOracleAbi,
			data,
		});
		calls.push({ to, functionName });
		const fault = state.faults?.[functionName];
		if (fault) throw fault;
		switch (functionName) {
			case "latestOutputIndex":
				return encodeOutputs(
					l2OutputOracleAbi,
					functionName,
					BigInt(state.outputs.length - 1),
				);
			case "L2_BLOCK_TIME":
				return encodeOutputs(
					l2OutputOracleAbi,
					functionName,
					state.l2BlockTime,
				);
			case "SUBMISSION_INTERVAL":
				return encodeOutputs(
					l2OutputOracleAbi,
					functionName,
					state.submissionInterval,
				);
			case "FINALIZATION_PERIOD_SECONDS":
				return encodeOutputs(
					l2OutputOracleAbi,
					functionName,
					state.finalizationPeriodSeconds,
				);
			case "getL2Output": {
				const output = state.outputs[Number((args as readonly [bigint])[0])];
				if (!output) throw new Error("fake oracle: output index out of range");
				return encodeOutputs(l2OutputOracleAbi, functionName, {
					outputRoot: `0x${"11".repeat(32)}`,
					timestamp: output.timestamp,
					l2BlockNumber: output.l2BlockNumber,
				});
			}
			default:
				throw new Error(`fake oracle: unsupported ${functionName}`);
		}
	}

	const version = state.portalVersions?.[to.toLowerCase()];
	if (version !== undefined || state.portalError || state.portalV3) {
		const { functionName, args } = decodePortalCall(data);
		calls.push({ to, functionName });
		if (state.portalError) throw state.portalError;
		const fault = state.faults?.[functionName];
		if (fault) throw fault;
		switch (functionName) {
			case "version":
				return encodeOutputs(portalAbi, functionName, version);
			case "provenWithdrawals": {
				const proven = state.withdrawals?.[args[0] as Hex];
				return encodeFunctionResult({
					abi: portalAbi,
					functionName: "provenWithdrawals",
					result: proven
						? [`0x${"11".repeat(32)}`, proven.provenTimestamp, 0n]
						: [zeroHash, 0n, 0n],
				});
			}
			case "finalizedWithdrawals":
				return encodeOutputs(
					portalAbi,
					functionName,
					state.withdrawals?.[args[0] as Hex]?.finalized ?? false,
				);
			case "numProofSubmitters":
				return encodeOutputs(
					portal2Abi,
					functionName,
					state.portalV3?.numProofSubmitters ?? 1n,
				);
			case "proofSubmitters":
				return encodeOutputs(
					portal2Abi,
					functionName,
					state.portalV3?.proofSubmitter ?? zeroAddress,
				);
			case "checkWithdrawal": {
				const v3 = state.portalV3;
				const submitter = (args as readonly [Hex, Address])[1];
				if (
					v3?.provenBy &&
					submitter.toLowerCase() !== v3.provenBy.toLowerCase()
				) {
					throw revert(
						"OptimismPortal: withdrawal has not been proven by proof submitter address yet",
					);
				}
				const outcome = v3?.checkWithdrawal;
				if (!outcome) return "0x";
				if ("revertReason" in outcome) throw revert(outcome.revertReason);
				throw new RawContractError({
					data: encodeErrorResult({
						abi: portal2Abi,
						errorName: outcome.errorName,
					}),
				});
			}
			default:
				throw new Error(`fake portal: unsupported ${functionName}`);
		}
	}

	throw new Error(`fake L1: unexpected eth_call to ${to}`);
}

/**
 * Creates an L1 client (mainnet chain by default, so Multicall3 is
 * configured). Pass `chain: null` to exercise the chain-less code paths.
 */
export function createFakeL1Client(
	state: FakeL1,
	options: { chain?: Chain | null | undefined } = {},
) {
	const { chain = mainnet } = options;
	const calls: RpcCall[] = [];
	const multicall3 = mainnet.contracts.multicall3.address.toLowerCase();
	const client = createClient({
		chain: chain ?? undefined,
		transport: custom(
			{
				async request({ method, params }: { method: string; params?: any }) {
					if (method !== "eth_call")
						throw new Error(`fake L1: unsupported ${method}`);
					const [{ to, data }] = params as [{ to: Address; data: Hex }];
					if (to.toLowerCase() !== multicall3)
						return answer(state, to, data, calls);

					const { args } = decodeFunctionData({ abi: multicall3Abi, data });
					const inner = (
						args as readonly [readonly { target: Address; callData: Hex }[]]
					)[0];
					const results = inner.map(({ target, callData }) => ({
						success: true,
						returnData: answer(state, target, callData, calls),
					}));
					return encodeOutputs(multicall3Abi, "aggregate3", results);
				},
			},
			{ retryCount: 0 },
		),
	});
	return { client, calls };
}

/** Minimal receipt for actions that only read `blockNumber`. */
export function receiptAt(blockNumber: bigint) {
	return { blockNumber } as TransactionReceipt;
}
/* c8 ignore stop */
