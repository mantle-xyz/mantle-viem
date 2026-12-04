import { createClient } from "viem";
import { getTransactionReceipt } from "viem/actions";
import { mainnet } from "viem/chains";
import { expect, test } from "vitest";
import { l1DepositReceipt } from "~test/src/l1DepositReceipt.js";
import { createRecordingTransport } from "~test/src/recordingTransport.js";
import { viemAtLeast } from "~test/src/viemVersion.js";
import { extractTransactionDepositedLogs } from "./extractTransactionDepositedLogs.js";

async function getDepositedLogs(rawReceipt: Record<string, unknown>) {
	const { transport } = createRecordingTransport({
		eth_getTransactionReceipt: rawReceipt,
	});
	const client = createClient({ chain: mainnet, transport });
	const receipt = await getTransactionReceipt(client, {
		hash: l1DepositReceipt.transactionHash,
	});
	return extractTransactionDepositedLogs(receipt);
}

// The same receipt as eth.drpc.org returns it (with `blockTimestamp` on each
// log) and as cloudflare-eth.com returns it (without).
test("a deposit log keeps the provider's blockTimestamp and adds none", async () => {
	const withTimestamp = await getDepositedLogs(l1DepositReceipt);
	const withoutTimestamp = await getDepositedLogs({
		...l1DepositReceipt,
		logs: l1DepositReceipt.logs.map(({ blockTimestamp: _, ...log }) => log),
	});

	expect(withTimestamp).toHaveLength(1);
	expect(withoutTimestamp).toHaveLength(1);
	// viem converts the log timestamp to a bigint from 2.42.1.
	expect(withTimestamp[0]!.blockTimestamp).toBe(
		viemAtLeast("2.42.1") ? 1_724_815_223n : "0x66ce9777",
	);
	expect(withoutTimestamp[0]!.blockTimestamp).toBeUndefined();

	const { blockTimestamp: _, ...rest } = withTimestamp[0]!;
	expect(withoutTimestamp[0]).toEqual(rest);
});
