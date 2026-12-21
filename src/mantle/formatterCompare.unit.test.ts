import { type Chain, createClient, defineChain } from "viem";
import { getTransaction, getTransactionReceipt } from "viem/actions";
import { chainConfig } from "viem/op-stack";
import { describe, expect, test } from "vitest";
import { mantleHoodiDepositTransaction } from "~test/src/blocks.js";
import {
	mantleArsiaReceipt,
	mantlePreArsiaReceipt,
} from "~test/src/receipts.js";
import { createRecordingTransport } from "~test/src/recordingTransport.js";
import { mantle } from "./chains/mantle.js";

// What this package adds over stock viem. Both clients get the identical RPC
// response and differ only in `formatters`, so every difference below is the
// package's doing.
//
// viem's formatters merge into the raw response instead of replacing it, so a
// Mantle field stock viem does not know about is not missing — it survives as
// the node's hex string under the same key. Nothing throws, and the caller
// reads "0x2943b" where a bigint was expected. That silent shape difference,
// not a missing property, is what these tests pin.
const stockOpStack = /*#__PURE__*/ defineChain({
	...chainConfig,
	id: mantle.id,
	name: "Mantle (stock OP Stack formatters)",
	nativeCurrency: mantle.nativeCurrency,
	rpcUrls: mantle.rpcUrls,
});

function bothClients(responses: Record<string, unknown>) {
	const clientFor = (chain: Chain) => {
		const { transport } = createRecordingTransport(responses);
		return createClient({ chain, transport });
	};
	return [clientFor(mantle), clientFor(stockOpStack)] as const;
}

type Fields = Record<string, unknown>;

async function bothReceipts(rpcReceipt: {
	transactionHash: `0x${string}`;
}): Promise<[Fields, Fields]> {
	const [ours, stock] = bothClients({
		eth_getTransactionReceipt: rpcReceipt,
	});
	const hash = rpcReceipt.transactionHash;
	return [
		(await getTransactionReceipt(ours, { hash })) as Fields,
		(await getTransactionReceipt(stock, { hash })) as Fields,
	];
}

// Mantle fee fields, with the type this package decodes them to.
const mantleOnlyFields = [
	["l1BaseFeeScalar", "bigint", 169019n],
	["l1BlobBaseFee", "bigint", 962282797079028n],
	["l1BlobBaseFeeScalar", "number", 0],
	["operatorFeeScalar", "number", 100000000],
	["operatorFeeConstant", "bigint", 0n],
	["tokenRatio", "bigint", 4347n],
	["daFootprintGasScalar", "number", 400],
] as const;

describe("transaction receipt", () => {
	test("after Arsia: the Mantle fee fields stay hex strings on stock viem", async () => {
		const [mantleReceipt, stockReceipt] =
			await bothReceipts(mantleArsiaReceipt);

		for (const [field, type, value] of mantleOnlyFields) {
			expect(typeof mantleReceipt[field]).toBe(type);
			expect(mantleReceipt[field]).toBe(value);
			expect(typeof stockReceipt[field]).toBe("string");
			expect(stockReceipt[field]).toBe(
				(mantleArsiaReceipt as Fields)[field as string],
			);
		}
	});

	test("after Arsia: the four OP Stack fee fields are decoded identically", async () => {
		const [mantleReceipt, stockReceipt] =
			await bothReceipts(mantleArsiaReceipt);

		for (const field of ["l1GasPrice", "l1GasUsed", "l1Fee", "l1FeeScalar"]) {
			expect(mantleReceipt[field]).toBe(stockReceipt[field]);
		}
		expect(mantleReceipt.l1Fee).toBe(260333028420444n);
		expect(mantleReceipt.l1FeeScalar).toBe(null);
	});

	// Before Arsia a Mantle node reports its fee scalar in `l1BaseFeeScalar`,
	// not in the OP Stack `l1FeeScalar`, which stays null on both sides.
	test("before Arsia: only this package decodes the legacy fee scalar", async () => {
		const [mantleReceipt, stockReceipt] = await bothReceipts(
			mantlePreArsiaReceipt,
		);

		expect(mantleReceipt.l1BaseFeeScalar).toBe(10000n);
		expect(stockReceipt.l1BaseFeeScalar).toBe("0x2710");
		expect(mantleReceipt.l1FeeScalar).toBe(null);
		expect(stockReceipt.l1FeeScalar).toBe(null);
	});
});

describe("deposit transaction", () => {
	test("only this package decodes ethValue and ethTxValue", async () => {
		const [ours, stock] = bothClients({
			eth_getTransactionByHash: mantleHoodiDepositTransaction,
		});
		const hash = mantleHoodiDepositTransaction.hash;
		const mantleTx = (await getTransaction(ours, { hash })) as Fields;
		const stockTx = (await getTransaction(stock, { hash })) as Fields;

		expect(mantleTx.ethValue).toBe(1000000000000000n);
		expect(mantleTx.ethTxValue).toBe(1000000000000n);
		expect(stockTx.ethValue).toBe(mantleHoodiDepositTransaction.ethValue);
		expect(stockTx.ethTxValue).toBe(mantleHoodiDepositTransaction.ethTxValue);

		// The MNT-denominated fields are shared, so they must agree.
		for (const field of ["type", "sourceHash", "mint", "value"]) {
			expect(mantleTx[field]).toBe(stockTx[field]);
		}
	});
});
