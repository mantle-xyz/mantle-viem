/* c8 ignore start */
// Offline fake L1 with a latest block, used by `*.unit.test.ts`: the client of
// `createFakeL1Client`, which also answers `eth_getBlockByNumber`.

import { createClient, custom, numberToHex } from "viem";
import { mainnet } from "viem/chains";
import { createFakeL1Client, type FakeL1 } from "./fakeL1.js";

export type FakeL1WithBlocks = FakeL1 & {
	/**
	 * The latest block at each `eth_getBlockByNumber` request, in order: its
	 * timestamp (seconds), or the error to throw. The last entry repeats.
	 */
	latestBlocks: readonly (bigint | Error)[];
};

export function createFakeL1ClientWithBlocks({
	latestBlocks,
	...state
}: FakeL1WithBlocks) {
	const fake = createFakeL1Client(state);
	const blockRequests: unknown[] = [];
	const client = createClient({
		chain: mainnet,
		transport: custom(
			{
				async request({ method, params }: { method: string; params?: any }) {
					if (method !== "eth_getBlockByNumber") {
						return fake.client.request({ method, params } as any);
					}
					blockRequests.push(params);
					const latest =
						latestBlocks[
							Math.min(blockRequests.length, latestBlocks.length) - 1
						]!;
					if (latest instanceof Error) throw latest;
					return {
						number: numberToHex(blockRequests.length),
						timestamp: numberToHex(latest),
					};
				},
			},
			{ retryCount: 0 },
		),
	});
	return { client, calls: fake.calls, blockRequests };
}
/* c8 ignore stop */
