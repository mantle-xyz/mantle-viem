import { expect, test } from "vitest";
import { mainnetClient } from "~test/src/utils.js";

import { extractTransactionDepositedLogs } from "./extractTransactionDepositedLogs.js";
import { getL2TransactionHash } from "./getL2TransactionHash.js";

test("e2e", async () => {
	const receipt = await mainnetClient.getTransactionReceipt({
		hash: "0xac1f228e28589c958e89bae67e13266fd8e83dcbaf817d7084c648438ff1de2f",
	});

	const [log] = extractTransactionDepositedLogs(receipt);

	const l2Hash = getL2TransactionHash({ log });

	expect(l2Hash).toEqual(
		"0x37824efe792292078ecb08151e52d66d0d098b47aea81bc3a5a6c3dab208d8bc",
	);
});
