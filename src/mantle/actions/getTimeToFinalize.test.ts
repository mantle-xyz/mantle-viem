import {
	getTransactionReceipt,
	mine,
	reset,
	setNextBlockTimestamp,
} from "viem/actions";
import { expect, test, vi } from "vitest";
import { anvilMantleSepolia, anvilSepolia } from "~test/src/anvil.js";

import { getWithdrawals } from "../utils/getWithdrawals.js";
import { getTimeToFinalize } from "./getTimeToFinalize.js";

const sepoliaClient = anvilSepolia.getClient();
const mantleSepoliaClient = anvilMantleSepolia.getClient();

test("default", async () => {
	await reset(sepoliaClient, {
		blockNumber: 6640685n,
		jsonRpcUrl: anvilSepolia.forkUrl,
	});
	await reset(mantleSepoliaClient, {
		blockNumber: 11997559n,
		jsonRpcUrl: anvilMantleSepolia.forkUrl,
	});

	const receipt = await getTransactionReceipt(mantleSepoliaClient, {
		hash: "0xe62a64c326be73305c87bb50c5685bfd0b0b7dbf092a1e9c35ccba4cca155bf3",
	});

	const [withdrawal] = getWithdrawals(receipt);

	vi.setSystemTime(new Date(1711008145099));

	const time = await getTimeToFinalize(sepoliaClient, {
		...withdrawal!,
		targetChain: mantleSepoliaClient.chain,
	});

	vi.useRealTimers();

	// The latest block (1725589500) is 60 s after the prove (1725589440), so
	// 300 - 60 s plus the 10 s buffer remain. The local clock only sets
	// `timestamp`.
	expect(time).toMatchInlineSnapshot(`
		{
		  "period": 300,
		  "seconds": 250,
		  "timestamp": 1711008395099,
		}
	`);
});

test("ready to finalize", async () => {
	await reset(sepoliaClient, {
		blockNumber: 6640685n,
		jsonRpcUrl: anvilSepolia.forkUrl,
	});
	await reset(mantleSepoliaClient, {
		blockNumber: 11997559n,
		jsonRpcUrl: anvilMantleSepolia.forkUrl,
	});

	const receipt = await getTransactionReceipt(mantleSepoliaClient, {
		hash: "0xe62a64c326be73305c87bb50c5685bfd0b0b7dbf092a1e9c35ccba4cca155bf3",
	});

	const [withdrawal] = getWithdrawals(receipt);

	// The portal finalizes once the block timestamp is strictly past the prove
	// (1725589440) plus the 300 s period. The local clock is 9 s past that
	// deadline in both steps.
	vi.setSystemTime(new Date(1725589749099));

	await setNextBlockTimestamp(sepoliaClient, { timestamp: 1725589740n });
	await mine(sepoliaClient, { blocks: 1 });
	const atDeadline = await getTimeToFinalize(sepoliaClient, {
		...withdrawal!,
		targetChain: mantleSepoliaClient.chain,
	});

	await setNextBlockTimestamp(sepoliaClient, { timestamp: 1725589741n });
	await mine(sepoliaClient, { blocks: 1 });
	const pastDeadline = await getTimeToFinalize(sepoliaClient, {
		...withdrawal!,
		targetChain: mantleSepoliaClient.chain,
	});

	vi.useRealTimers();

	expect(atDeadline).toMatchInlineSnapshot(`
		{
		  "period": 300,
		  "seconds": 10,
		  "timestamp": 1725589759099,
		}
	`);
	expect(pastDeadline).toMatchInlineSnapshot(`
		{
		  "period": 300,
		  "seconds": 0,
		  "timestamp": 1725589749099,
		}
	`);
});
