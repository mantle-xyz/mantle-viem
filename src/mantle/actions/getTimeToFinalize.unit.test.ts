import { mainnet } from "viem/chains";
import { afterEach, describe, expect, test, vi } from "vitest";
import { oracleAddress } from "~test/src/fakeL1.js";
import { createFakeL1ClientWithBlocks } from "~test/src/fakeL1Blocks.js";
import { mantle } from "../chains/index.js";
import { getTimeToFinalize } from "./getTimeToFinalize.js";

const withdrawalHash = `0x${"ab".repeat(32)}` as const;
const PROVEN_AT = 1_700_000_000n;
const portalAddress = mantle.contracts.portal[mainnet.id].address;
const parameters = {
	withdrawalHash,
	l2OutputOracleAddress: oracleAddress,
	portalAddress,
} as const;

function createL1Client(
	period: bigint,
	latestBlocks: readonly (bigint | Error)[],
) {
	return createFakeL1ClientWithBlocks({
		outputs: [],
		submissionInterval: 1800n,
		l2BlockTime: 2n,
		finalizationPeriodSeconds: period,
		portalVersions: { [portalAddress.toLowerCase()]: "1.7.0" },
		withdrawals: { [withdrawalHash]: { provenTimestamp: PROVEN_AT } },
		latestBlocks,
	});
}

afterEach(() => {
	vi.useRealTimers();
});

// The portal finalizes a withdrawal only once the block timestamp is strictly
// past `provenTimestamp + FINALIZATION_PERIOD_SECONDS` (the deadline). The local
// clock disagrees with the latest L1 block in every case; it only sets the
// returned `timestamp`.
describe.each([
	["1 h", 3_600n],
	["12 h", 43_200n],
])("%s finalization period", (_, period) => {
	const deadline = PROVEN_AT + period;

	test.each([
		// [case, latest L1 block and local clock relative to the deadline, seconds]
		["L1 block 6 s before the deadline, local clock 6 s past it", -6n, 6n, 16],
		["L1 block at the deadline, local clock 12 s past it", 0n, 12n, 10],
		["L1 block 1 s past the deadline, local clock 30 s before it", 1n, -30n, 0],
	])("%s", async (_, block, local, seconds) => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(Number(deadline + local) * 1000);
		const { client, blockRequests } = createL1Client(period, [
			deadline + block,
		]);

		expect(await getTimeToFinalize(client, parameters)).toEqual({
			period: Number(period),
			seconds,
			timestamp: Date.now() + seconds * 1000,
		});
		expect(blockRequests).toEqual([["latest", false]]);
	});
});

test("a failing latest-block request rejects with its error", async () => {
	const { client } = createL1Client(43_200n, [
		new Error("latest block unavailable"),
	]);

	await expect(getTimeToFinalize(client, parameters)).rejects.toThrowError(
		"latest block unavailable",
	);
});
