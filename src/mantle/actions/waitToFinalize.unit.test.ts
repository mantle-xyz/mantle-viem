import { mainnet } from "viem/chains";
import { afterEach, expect, test, vi } from "vitest";
import { oracleAddress } from "~test/src/fakeL1.js";
import { createFakeL1ClientWithBlocks } from "~test/src/fakeL1Blocks.js";
import { mantle } from "../chains/index.js";
import { waitToFinalize } from "./waitToFinalize.js";

const withdrawalHash = `0x${"ab".repeat(32)}` as const;
const PROVEN_AT = 1_700_000_000n;
const PERIOD = 43_200n;
// The portal finalizes only once the block timestamp is strictly past it.
const DEADLINE = PROVEN_AT + PERIOD;
const portalAddress = mantle.contracts.portal[mainnet.id].address;
const parameters = {
	withdrawalHash,
	l2OutputOracleAddress: oracleAddress,
	portalAddress,
} as const;

function createL1Client(latestBlocks: readonly (bigint | Error)[]) {
	return createFakeL1ClientWithBlocks({
		outputs: [],
		submissionInterval: 1800n,
		l2BlockTime: 2n,
		finalizationPeriodSeconds: PERIOD,
		portalVersions: { [portalAddress.toLowerCase()]: "1.7.0" },
		withdrawals: { [withdrawalHash]: { provenTimestamp: PROVEN_AT } },
		latestBlocks,
	});
}

afterEach(() => {
	vi.useRealTimers();
});

test("waits again while the latest L1 block is not past the deadline", async () => {
	vi.useFakeTimers({ toFake: ["Date", "setTimeout"] });
	vi.setSystemTime(Number(DEADLINE - 5n) * 1000);
	// After the first wait, the latest block is still at the deadline (missed
	// slots or a lagging RPC node).
	const { client, blockRequests } = createL1Client([
		DEADLINE - 5n,
		DEADLINE,
		DEADLINE + 1n,
	]);
	let returned = false;
	waitToFinalize(client, parameters).then(() => {
		returned = true;
	});

	// 5 s to the deadline, plus the 10 s buffer.
	await vi.advanceTimersByTimeAsync(15_000);
	expect(returned).toBe(false);

	await vi.advanceTimersByTimeAsync(10_000);
	expect(returned).toBe(true);
	expect(blockRequests).toHaveLength(3);
});

test("rejects when the latest-block request after a wait fails", async () => {
	vi.useFakeTimers({ toFake: ["Date", "setTimeout"] });
	vi.setSystemTime(Number(DEADLINE - 5n) * 1000);
	const { client } = createL1Client([
		DEADLINE - 5n,
		new Error("latest block unavailable"),
	]);

	const rejected = expect(
		waitToFinalize(client, parameters),
	).rejects.toThrowError("latest block unavailable");
	await vi.advanceTimersByTimeAsync(15_000);
	await rejected;
});
