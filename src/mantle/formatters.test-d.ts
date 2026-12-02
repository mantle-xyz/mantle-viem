import { describe, expectTypeOf, test } from "vitest";

import { createPublicClient, http } from "viem";
import type { Hash } from "viem";
import { getBlock, getTransaction, getTransactionReceipt } from "viem/actions";
import { mantle } from "./chains/index.js";
import { formatters } from "./formatters.js";
import type { OpStackRpcBlock } from "./types/block.js";

describe("block", () => {
	expectTypeOf(formatters.block.format)
		.parameter(0)
		.toEqualTypeOf<OpStackRpcBlock>();
});

describe("transaction", () => {
	expectTypeOf<
		ReturnType<typeof formatters.transaction.format>["sourceHash"]
	>().toEqualTypeOf<`0x${string}` | undefined>();
	expectTypeOf<
		ReturnType<typeof formatters.transaction.format>["mint"]
	>().toEqualTypeOf<bigint | undefined>();
	expectTypeOf<
		ReturnType<typeof formatters.transaction.format>["ethValue"]
	>().toEqualTypeOf<bigint | undefined>();
	expectTypeOf<
		ReturnType<typeof formatters.transaction.format>["ethTxValue"]
	>().toEqualTypeOf<bigint | undefined>();
	expectTypeOf<
		ReturnType<typeof formatters.transaction.format>["isSystemTx"]
	>().toEqualTypeOf<boolean | undefined>();
});

describe("smoke", () => {
	test("block", async () => {
		const client = createPublicClient({
			chain: mantle,
			transport: http(),
		});

		const block = await getBlock(client, {
			blockNumber: 16645775n,
		});
		expectTypeOf(block.transactions).toEqualTypeOf<Hash[]>();

		const block_includeTransactions = await getBlock(client, {
			blockNumber: 16645775n,
			includeTransactions: true,
		});
		expectTypeOf(
			block_includeTransactions.transactions[0].sourceHash,
		).toEqualTypeOf<`0x${string}` | undefined>();
		expectTypeOf(
			block_includeTransactions.transactions[0].type === "deposit" &&
				block_includeTransactions.transactions[0].sourceHash,
		).toEqualTypeOf<false | `0x${string}`>();
		expectTypeOf(
			block_includeTransactions.transactions[0].type === "eip1559" &&
				block_includeTransactions.transactions[0].sourceHash,
		).toEqualTypeOf<false | undefined>();
	});

	test("transaction", async () => {
		const client = createPublicClient({
			chain: mantle,
			transport: http(),
		});

		const transaction = await getTransaction(client, {
			blockNumber: 16628100n,
			index: 0,
		});

		expectTypeOf(transaction.type).toEqualTypeOf<
			"legacy" | "eip2930" | "eip1559" | "eip4844" | "eip7702" | "deposit"
		>();
		expectTypeOf(
			transaction.type === "deposit" && transaction.isSystemTx,
		).toEqualTypeOf<boolean | undefined>();
		expectTypeOf(
			transaction.type === "deposit" && transaction.sourceHash,
		).toEqualTypeOf<false | `0x${string}`>();
		expectTypeOf(
			transaction.type === "deposit" && transaction.mint,
		).toEqualTypeOf<false | undefined | bigint>();
		expectTypeOf(
			transaction.type === "deposit" && transaction.ethValue,
		).toEqualTypeOf<false | undefined | bigint>();
		expectTypeOf(
			transaction.type === "deposit" && transaction.ethTxValue,
		).toEqualTypeOf<false | undefined | bigint>();
		expectTypeOf(
			transaction.type === "eip1559" && transaction.isSystemTx,
		).toEqualTypeOf<false | undefined>();
		expectTypeOf(
			transaction.type === "eip1559" && transaction.sourceHash,
		).toEqualTypeOf<false | undefined>();
		expectTypeOf(
			transaction.type === "eip1559" && transaction.mint,
		).toEqualTypeOf<false | undefined>();
		expectTypeOf(
			transaction.type === "eip1559" && transaction.ethValue,
		).toEqualTypeOf<false | undefined>();
		expectTypeOf(
			transaction.type === "eip1559" && transaction.ethTxValue,
		).toEqualTypeOf<false | undefined>();
	});

	test("transaction receipt", async () => {
		const client = createPublicClient({
			chain: mantle,
			transport: http(),
		});

		const transactionReceipt = await getTransactionReceipt(client, {
			hash: "0x",
		});

		expectTypeOf(transactionReceipt.l1Fee).toEqualTypeOf<bigint | null>();
		expectTypeOf(transactionReceipt.l1FeeScalar).toEqualTypeOf<number | null>();
		expectTypeOf(transactionReceipt.l1GasPrice).toEqualTypeOf<bigint | null>();
		expectTypeOf(transactionReceipt.l1GasUsed).toEqualTypeOf<bigint | null>();
		expectTypeOf(transactionReceipt.depositNonce).toEqualTypeOf<
			bigint | undefined
		>();
		expectTypeOf(transactionReceipt.depositReceiptVersion).toEqualTypeOf<
			number | undefined
		>();
		expectTypeOf(transactionReceipt.l1BaseFeeScalar).toEqualTypeOf<
			bigint | undefined
		>();
		expectTypeOf(transactionReceipt.l1BlobBaseFee).toEqualTypeOf<
			bigint | undefined
		>();
		expectTypeOf(transactionReceipt.l1BlobBaseFeeScalar).toEqualTypeOf<
			number | undefined
		>();
		expectTypeOf(transactionReceipt.operatorFeeScalar).toEqualTypeOf<
			number | undefined
		>();
		expectTypeOf(transactionReceipt.operatorFeeConstant).toEqualTypeOf<
			bigint | undefined
		>();
		expectTypeOf(transactionReceipt.tokenRatio).toEqualTypeOf<
			bigint | undefined
		>();
		expectTypeOf(transactionReceipt.daFootprintGasScalar).toEqualTypeOf<
			number | undefined
		>();
	});
});
