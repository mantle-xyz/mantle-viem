import {
	getBlock,
	getTransactionReceipt,
	mine,
	reset,
	setNextBlockTimestamp,
} from "viem/actions";
import { beforeEach, expect, test } from "vitest";
import { anvilMantleSepolia, anvilSepolia } from "~test/src/anvil.js";

import { mantleSepoliaTestnet } from "../chains/mantleSepoliaTestnet.js";
import { getWithdrawals } from "../utils/getWithdrawals.js";
import { wait } from "../utils/wait.js";
import { getTimeToFinalize } from "./getTimeToFinalize.js";
import { waitToFinalize } from "./waitToFinalize.js";

const sepoliaClient = anvilSepolia.getClient();
const mantleSepoliaClient = anvilMantleSepolia.getClient();

// The withdrawal is proven in the fork block (1725554868) and the period is
// 300 s. The portal finalizes once the block timestamp is past the deadline.
const deadline = 1725555168n;

beforeEach(async () => {
	await reset(sepoliaClient, {
		blockNumber: 6638346n,
		jsonRpcUrl: anvilSepolia.forkUrl,
	});
	await reset(mantleSepoliaClient, {
		blockNumber: 11997560n,
		jsonRpcUrl: anvilMantleSepolia.forkUrl,
	});
});

test("default", async () => {
	const receipt = await getTransactionReceipt(mantleSepoliaClient, {
		hash: "0x90a949af815b4715ff6686a0dbafec0d3d9d7c33fe9911a3d172b5584e9f6cbb",
	});

	const [withdrawal] = getWithdrawals(receipt);

	await setNextBlockTimestamp(sepoliaClient, { timestamp: deadline - 1n });
	await mine(sepoliaClient, { blocks: 1 });

	// Load the fork state up front, so that the first check is fast.
	await getTimeToFinalize(sepoliaClient, {
		...withdrawal!,
		targetChain: mantleSepoliaTestnet,
	});

	const [timestamp] = await Promise.all([
		waitToFinalize(sepoliaClient, {
			...withdrawal!,
			targetChain: mantleSepoliaTestnet,
		}).then(async () => (await getBlock(sepoliaClient)).timestamp),
		// Pass the deadline between the second check (after 11 seconds) and the
		// third (after 22 seconds).
		(async () => {
			await wait(16_000);
			await setNextBlockTimestamp(sepoliaClient, { timestamp: deadline + 1n });
			await mine(sepoliaClient, { blocks: 1 });
		})(),
	]);

	expect(timestamp).toBe(deadline + 1n);
}, 40_000);

test("ready to finalize", async () => {
	const receipt = await getTransactionReceipt(mantleSepoliaClient, {
		hash: "0x90a949af815b4715ff6686a0dbafec0d3d9d7c33fe9911a3d172b5584e9f6cbb",
	});

	const [withdrawal] = getWithdrawals(receipt);

	await setNextBlockTimestamp(sepoliaClient, { timestamp: deadline + 2n });
	await mine(sepoliaClient, { blocks: 1 });

	await waitToFinalize(sepoliaClient, {
		...withdrawal!,
		targetChain: mantleSepoliaTestnet,
	});
}, 20000);
