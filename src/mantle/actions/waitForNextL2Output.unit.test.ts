import { createClient } from "viem";
import { getTransactionReceipt } from "viem/actions";
import { mainnet } from "viem/chains";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
	createFakeL1Client,
	type FakeL1,
	oracleAddress,
} from "~test/src/fakeL1.js";
import { createRecordingTransport } from "~test/src/recordingTransport.js";
import { withdrawalReceipt } from "~test/src/withdrawalReceipt.js";
import { mantleSepoliaTestnet } from "../chains/mantleSepoliaTestnet.js";
import { getL2Output, type GetL2OutputParameters } from "./getL2Output.js";
import { getTimeToNextL2Output } from "./getTimeToNextL2Output.js";
import { waitForNextL2Output } from "./waitForNextL2Output.js";
import { waitToProve } from "./waitToProve.js";

// Spies around the real actions: every call still reaches the fake L1, the
// spies only count the checks and the estimates.
vi.mock("./getL2Output.js", async (importOriginal) => {
	const actual = await importOriginal<typeof import("./getL2Output.js")>();
	return { ...actual, getL2Output: vi.fn(actual.getL2Output) };
});
vi.mock("./getTimeToNextL2Output.js", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("./getTimeToNextL2Output.js")>();
	return {
		...actual,
		getTimeToNextL2Output: vi.fn(actual.getTimeToNextL2Output),
	};
});
const checks = vi.mocked(getL2Output);
const estimates = vi.mocked(getTimeToNextL2Output);

// L: latest output block; S: SUBMISSION_INTERVAL (blocks of 2 s). Outputs come
// every ceil(3600 s * 1.1) = 3961 s (3600 * 1.1 is 3960.0000000000005 in
// floating point), and 1653 s have passed since the latest one, so the next is
// estimated 2308 s away, the value the fork test pins too.
const L = 1_000_000n;
const S = 1800n;
const OUTPUT_TS = 1_700_000_000n;
const ELAPSED = 1653n;
const outputRoot = `0x${"11".repeat(32)}` as const;
const latestOutput = {
	outputIndex: 1n,
	outputRoot,
	timestamp: OUTPUT_TS,
	l2BlockNumber: L,
};

function createState(): FakeL1 {
	return {
		outputs: [
			{ l2BlockNumber: L - S, timestamp: OUTPUT_TS - 3600n },
			{ l2BlockNumber: L, timestamp: OUTPUT_TS },
		],
		submissionInterval: S,
		l2BlockTime: 2n,
	};
}

/** Runs pending promise callbacks without advancing the fake clock. */
const flush = () => new Promise((resolve) => setImmediate(resolve));

async function advance(ms: number) {
	await vi.advanceTimersByTimeAsync(ms);
	await flush();
}

function track<T>(promise: Promise<T>) {
	const state: { settled: boolean; value?: T; error?: unknown } = {
		settled: false,
	};
	promise.then(
		(value) => Object.assign(state, { settled: true, value }),
		(error) => Object.assign(state, { settled: true, error }),
	);
	return state;
}

/** Keeps the next check real and returns a getter for the error it throws. */
async function captureFirstCheckError() {
	const actual =
		await vi.importActual<typeof import("./getL2Output.js")>(
			"./getL2Output.js",
		);
	let firstCheck: Promise<unknown> | undefined;
	checks.mockImplementationOnce(
		(client, parameters) =>
			(firstCheck = actual.getL2Output(client, parameters)) as never,
	);
	return () => firstCheck!.catch((error: unknown) => error);
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
	vi.setSystemTime(Number(OUTPUT_TS + ELAPSED) * 1000);
});

afterEach(() => {
	vi.useRealTimers();
	vi.clearAllMocks();
});

describe("waitForNextL2Output", () => {
	test.each([
		["equals", L],
		["is below", L - 1n],
	] as const)(
		"block %s the latest output block: returns it without estimating or waiting",
		async (_, l2BlockNumber) => {
			const { client } = createFakeL1Client(createState());

			const result = track(
				waitForNextL2Output(client, {
					l2BlockNumber,
					l2OutputOracleAddress: oracleAddress,
				}),
			);
			await flush();

			expect(result).toEqual({ settled: true, value: latestOutput });
			expect(checks).toHaveBeenCalledTimes(1);
			expect(estimates).not.toHaveBeenCalled();
			expect(vi.getTimerCount()).toBe(0);
		},
	);

	test("block not covered yet: estimates once, re-checks at the estimate, then polls at pollingInterval", async () => {
		const state = createState();
		const { client } = createFakeL1Client(state);

		const result = track(
			waitForNextL2Output(client, {
				l2BlockNumber: L + 1n,
				l2OutputOracleAddress: oracleAddress,
				pollingInterval: 1_500,
			}),
		);
		await flush();
		expect(checks).toHaveBeenCalledTimes(1);
		expect(estimates).toHaveBeenCalledTimes(1);

		await advance(2_308_000 - 1);
		expect(checks).toHaveBeenCalledTimes(1);
		await advance(1);
		expect(checks).toHaveBeenCalledTimes(2);

		await advance(1_499);
		expect(checks).toHaveBeenCalledTimes(2);
		await advance(1);
		expect(checks).toHaveBeenCalledTimes(3);

		state.outputs.push({ l2BlockNumber: L + S, timestamp: OUTPUT_TS + 3600n });
		await advance(1_500);
		expect(checks).toHaveBeenCalledTimes(4);
		expect(result).toEqual({
			settled: true,
			value: {
				outputIndex: 2n,
				outputRoot,
				timestamp: OUTPUT_TS + 3600n,
				l2BlockNumber: L + S,
			},
		});
		expect(estimates).toHaveBeenCalledTimes(1);
		expect(vi.getTimerCount()).toBe(0);
	});

	test("RPC error on the first check: returned as is, without an estimate", async () => {
		// No responses configured: every RPC request fails.
		const { transport, requests } = createRecordingTransport({});
		const client = createClient({ chain: mainnet, transport });
		const firstCheckError = await captureFirstCheckError();

		const result = track(
			waitForNextL2Output(client, {
				l2BlockNumber: L + 1n,
				l2OutputOracleAddress: oracleAddress,
			}),
		);
		await flush();

		expect(estimates).not.toHaveBeenCalled();
		expect(checks).toHaveBeenCalledTimes(1);
		expect(result.settled).toBe(true);
		expect(result.error).toBe(await firstCheckError());
		expect(requests).toHaveLength(1);
		expect(vi.getTimerCount()).toBe(0);
	});

	test("estimate error: returned at once, without polling", async () => {
		const estimateError = new Error("estimate failed");
		estimates.mockRejectedValueOnce(estimateError);
		const { client } = createFakeL1Client(createState());

		const result = track(
			waitForNextL2Output(client, {
				l2BlockNumber: L + 1n,
				l2OutputOracleAddress: oracleAddress,
			}),
		);
		await flush();

		expect(result.settled).toBe(true);
		expect(result.error).toBe(estimateError);
		expect(checks).toHaveBeenCalledTimes(1);
		expect(estimates).toHaveBeenCalledTimes(1);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe("waitForNextL2Output with the earliest strategy", () => {
	// Accepted without a cast: only object literals get excess-property checks.
	const parameters = {
		l2BlockNumber: L + 1n,
		l2OutputOracleAddress: oracleAddress,
		strategy: "earliest",
	} satisfies GetL2OutputParameters<typeof mainnet>;
	const notProposed =
		"L2OutputOracle: cannot get output for a block that has not been proposed";

	// How the oracle's revert reaches viem: with ABI-encoded Error(string) data,
	// or, from an RPC that drops the data, only as the error message.
	describe.each(["data", "message", "prefixed message"] as const)(
		"revert as %s",
		(revertFormat) => {
			test("block not proposed yet: estimates once and keeps waiting", async () => {
				const state: FakeL1 = { ...createState(), revertFormat };
				const { client } = createFakeL1Client(state);

				const result = track(waitForNextL2Output(client, parameters));
				await flush();
				expect(checks).toHaveBeenCalledTimes(1);
				expect(estimates).toHaveBeenCalledTimes(1);

				// Still not proposed at the estimate, so it keeps polling.
				await advance(2_308_000);
				expect(checks).toHaveBeenCalledTimes(2);
				expect(result.settled).toBe(false);

				state.outputs.push({
					l2BlockNumber: L + S,
					timestamp: OUTPUT_TS + 3600n,
				});
				await advance(client.pollingInterval);
				expect(result).toEqual({
					settled: true,
					value: {
						outputIndex: 2n,
						outputRoot,
						timestamp: OUTPUT_TS + 3600n,
						l2BlockNumber: L + S,
					},
				});
				expect(estimates).toHaveBeenCalledTimes(1);
				expect(vi.getTimerCount()).toBe(0);
			});

			test.each([
				// getL2OutputIndexAfter's other reason: no output exists at all (for
				// example a wrong oracle address), which waiting does not fix. A
				// loose match on the text would swallow it.
				[
					"unrelated reason",
					"getL2OutputIndexAfter",
					"L2OutputOracle: cannot get output as no outputs have been proposed yet",
					parameters,
				],
				// Only a revert of getL2OutputIndexAfter means "not proposed yet".
				[
					"same reason from another call",
					"latestOutputIndex",
					notProposed,
					{ l2BlockNumber: L + 1n, l2OutputOracleAddress: oracleAddress },
				],
			] as const)(
				"%s: returned as is, without an estimate",
				async (_, functionName, reason, waitParameters) => {
					const { client } = createFakeL1Client({
						...createState(),
						revertFormat,
						oracleReverts: { [functionName]: reason },
					});
					const firstCheckError = await captureFirstCheckError();

					const result = track(waitForNextL2Output(client, waitParameters));
					await flush();

					expect(estimates).not.toHaveBeenCalled();
					expect(checks).toHaveBeenCalledTimes(1);
					expect(result.settled).toBe(true);
					expect(result.error).toBe(await firstCheckError());
					expect(result.error).toMatchObject({
						functionName,
						cause: { reason: expect.stringContaining(reason) },
					});
					expect(vi.getTimerCount()).toBe(0);
				},
			);
		},
	);
});

describe("waitToProve", () => {
	test("block already covered: returns { output, withdrawal } without estimating or waiting", async () => {
		const { transport } = createRecordingTransport({
			eth_getTransactionReceipt: withdrawalReceipt,
		});
		const receipt = await getTransactionReceipt(
			createClient({ chain: mantleSepoliaTestnet, transport }),
			{ hash: withdrawalReceipt.transactionHash },
		);
		const receiptBlock = 7_023_808n;
		const { client } = createFakeL1Client({
			...createState(),
			outputs: [{ l2BlockNumber: receiptBlock, timestamp: OUTPUT_TS }],
		});

		const result = track(
			waitToProve(client, { receipt, l2OutputOracleAddress: oracleAddress }),
		);
		await flush();

		expect(result).toEqual({
			settled: true,
			value: {
				output: {
					outputIndex: 0n,
					outputRoot,
					timestamp: OUTPUT_TS,
					l2BlockNumber: receiptBlock,
				},
				withdrawal: expect.objectContaining({
					withdrawalHash:
						"0xa490493880743334cb2a899bc3659363c6263c78fc7f6bf59c2e0e932758b728",
				}),
			},
		});
		expect(estimates).not.toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(0);
	});
});
