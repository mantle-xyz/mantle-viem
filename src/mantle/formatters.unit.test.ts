import { createClient, type Hash, keccak256 } from "viem";
import { getBlock, getTransaction, getTransactionReceipt } from "viem/actions";
import { assert, describe, expect, test } from "vitest";
import {
	mantleBlock,
	mantleHoodiDepositBlock,
	mantleHoodiDepositTransaction,
} from "~test/src/blocks.js";
import {
	mantleArsiaReceipt,
	mantleDepositReceipt,
	mantleHoodiArsiaReceipt,
	mantleHoodiDepositReceipt,
	mantlePreArsiaReceipt,
	mantleSepoliaArsiaReceipt,
	mantleSepoliaDepositReceipt,
} from "~test/src/receipts.js";
import { createRecordingTransport } from "~test/src/recordingTransport.js";
import { mantle } from "./chains/mantle.js";
import { serializeTransaction } from "./serializers.js";

// Every Mantle chain uses the formatters of chainConfig, so the mainnet chain
// formats the responses of all three networks. Expected values were converted
// from the raw hex independently with foundry (`cast to-dec`, `cast max-uint`).

function clientFor(responses: Record<string, unknown>) {
	const { transport, requests } = createRecordingTransport(responses);
	return { client: createClient({ chain: mantle, transport }), requests };
}

function formatReceipt(rpcReceipt: { transactionHash: Hash }) {
	const { client } = clientFor({ eth_getTransactionReceipt: rpcReceipt });
	return getTransactionReceipt(client, { hash: rpcReceipt.transactionHash });
}

// Formats an RPC deposit with getTransaction and with getBlock
// (includeTransactions), which must give the same transaction.
async function formatDeposit(rpcTransaction: object) {
	const { client } = clientFor({
		eth_getTransactionByHash: rpcTransaction,
		eth_getBlockByNumber: {
			...mantleHoodiDepositBlock,
			transactions: [rpcTransaction],
		},
	});
	const tx = await getTransaction(client, {
		hash: mantleHoodiDepositTransaction.hash,
	});
	const block = await getBlock(client, { includeTransactions: true });
	expect(block.transactions).toStrictEqual([tx]);
	assert(tx.type === "deposit");
	return tx;
}

const depositFields = ["depositNonce", "depositReceiptVersion"] as const;
const arsiaFields = [
	"l1BaseFeeScalar",
	"l1BlobBaseFee",
	"l1BlobBaseFeeScalar",
	"operatorFeeScalar",
	"operatorFeeConstant",
	"tokenRatio",
	"daFootprintGasScalar",
] as const;

describe("transaction receipt", () => {
	test.each([
		[
			"Mantle",
			mantleArsiaReceipt,
			{
				l1BaseFeeScalar: 169019n,
				l1BlobBaseFee: 962282797079028n,
				l1BlobBaseFeeScalar: 0, // "0x0"
				operatorFeeScalar: 100000000,
				operatorFeeConstant: 0n, // "0x0"
				tokenRatio: 4347n,
				daFootprintGasScalar: 400,
				l1GasPrice: 42831762n,
				l1GasUsed: 8272n,
				l1Fee: 260333028420444n,
				l1FeeScalar: null,
			},
		],
		[
			"Mantle Sepolia",
			mantleSepoliaArsiaReceipt,
			{
				l1BaseFeeScalar: 169019n,
				l1BlobBaseFee: 9382226008n,
				l1BlobBaseFeeScalar: 4544124,
				operatorFeeScalar: 100000000,
				operatorFeeConstant: 0n,
				tokenRatio: 4338n,
				daFootprintGasScalar: 400,
				l1GasPrice: 9n,
				l1GasUsed: 4043n,
				l1Fee: 46735722794328156n,
				l1FeeScalar: null,
			},
		],
		[
			"Mantle Hoodi",
			mantleHoodiArsiaReceipt,
			{
				l1BaseFeeScalar: 169019n,
				l1BlobBaseFee: 53200708n,
				l1BlobBaseFeeScalar: 4544124,
				operatorFeeScalar: 100000000,
				operatorFeeConstant: 0n,
				tokenRatio: 4343n,
				daFootprintGasScalar: 400,
				l1GasPrice: 1035844039n,
				l1GasUsed: 1600n,
				l1Fee: 1321569598100344n,
				l1FeeScalar: null,
			},
		],
	] as const)("%s: Arsia fee fields", async (_, rpcReceipt, expected) => {
		const receipt = await formatReceipt(rpcReceipt);
		expect(receipt).toMatchObject(expected);
		for (const field of depositFields)
			expect(receipt).not.toHaveProperty(field);
	});

	test.each([
		["Mantle", mantleDepositReceipt, 42860766n],
		["Mantle Sepolia", mantleSepoliaDepositReceipt, 47000095n],
		["Mantle Hoodi", mantleHoodiDepositReceipt, 8127687n],
	] as const)("%s: deposit", async (_, rpcReceipt, depositNonce) => {
		const receipt = await formatReceipt(rpcReceipt);
		expect(receipt).toMatchObject({
			depositNonce,
			l1GasPrice: null,
			l1GasUsed: null,
			l1Fee: null,
			l1FeeScalar: null,
		});
		// No Mantle network returns depositReceiptVersion.
		expect(receipt).not.toHaveProperty("depositReceiptVersion");
		for (const field of arsiaFields) expect(receipt).not.toHaveProperty(field);
	});

	test("Mantle, before Arsia: legacy fee scalar, no Arsia scalars", async () => {
		const receipt = await formatReceipt(mantlePreArsiaReceipt);
		expect(receipt).toMatchObject({
			// The legacy scalar 0.01 (6 decimals), returned instead of l1FeeScalar.
			l1BaseFeeScalar: 10000n,
			tokenRatio: 3749n,
			l1GasPrice: 1951362183n,
			l1GasUsed: 3012n,
			l1Fee: 220347583540898n,
			l1FeeScalar: null,
		});
		for (const field of [
			...depositFields,
			"l1BlobBaseFee",
			"l1BlobBaseFeeScalar",
			"operatorFeeScalar",
			"operatorFeeConstant",
			"daFootprintGasScalar",
		])
			expect(receipt).not.toHaveProperty(field);
	});

	// [field, value of "0x0", widest value a Mantle node can return, its value]
	test.each([
		["depositNonce", 0n, "0xffffffffffffffff", 18446744073709551615n], // uint64
		["depositReceiptVersion", 0, "0x1", 1], // version 1 is the only one defined
		[
			"l1BaseFeeScalar", // reth: legacy scalar saturated to u128
			0n,
			"0xffffffffffffffffffffffffffffffff",
			340282366920938463463374607431768211455n,
		],
		[
			"l1BlobBaseFee", // op-geth: big.Int from a 256-bit slot
			0n,
			"0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
			115792089237316195423570985008687907853269984665640564039457584007913129639935n,
		],
		["l1BlobBaseFeeScalar", 0, "0xffffffff", 4294967295], // uint32
		["operatorFeeScalar", 0, "0xffffffff", 4294967295], // uint32
		["operatorFeeConstant", 0n, "0xffffffffffffffff", 18446744073709551615n], // uint64
		[
			"tokenRatio", // op-geth: big.Int from a 256-bit slot
			0n,
			"0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
			115792089237316195423570985008687907853269984665640564039457584007913129639935n,
		],
		["daFootprintGasScalar", 0, "0xffff", 65535], // uint16
	] as const)(
		"%s: 0x0 stays zero, the widest value stays exact",
		async (field, zero, widest, widestValue) => {
			const zeroReceipt = await formatReceipt({
				...mantleArsiaReceipt,
				[field]: "0x0",
			});
			expect(zeroReceipt[field]).toBe(zero);
			const widestReceipt = await formatReceipt({
				...mantleArsiaReceipt,
				[field]: widest,
			});
			expect(widestReceipt[field]).toBe(widestValue);
		},
	);
});

describe("deposit transactions", () => {
	test("getBlock requests pending transactions and formats a Mantle deposit", async () => {
		// Model a pending RPC response using the amounts from a mined Hoodi deposit.
		const { client, requests } = clientFor({
			eth_getBlockByNumber: {
				...mantleHoodiDepositBlock,
				hash: null,
				number: null,
				nonce: null,
				logsBloom: null,
				transactions: [
					{
						...mantleHoodiDepositTransaction,
						blockHash: null,
						blockNumber: null,
						blockTimestamp: null,
						transactionIndex: null,
					},
				],
			},
		});

		const block = await getBlock(client, {
			blockTag: "pending",
			includeTransactions: true,
		});
		expect(requests).toEqual([
			{ method: "eth_getBlockByNumber", params: ["pending", true] },
		]);
		expect(block).toMatchObject({
			hash: null,
			number: null,
			transactions: [
				{
					type: "deposit",
					blockHash: null,
					blockNumber: null,
					transactionIndex: null,
					ethValue: 1_000_000_000_000_000n,
					ethTxValue: 1_000_000_000_000n,
				},
			],
		});
	});

	test("getBlock keeps the deposit fields (Mantle Hoodi block 7,220,495)", async () => {
		const { client, requests } = clientFor({
			eth_getBlockByNumber: mantleHoodiDepositBlock,
		});
		const block = await getBlock(client, {
			blockNumber: 7220495n,
			includeTransactions: true,
		});
		expect(requests).toEqual([
			{ method: "eth_getBlockByNumber", params: ["0x6e2d0f", true] },
		]);
		expect(block.transactions.map((tx) => tx.type)).toEqual(
			Array(11).fill("deposit"),
		);

		const [l1Attributes, , , , nineFields, , , , ethValues, allValues] =
			block.transactions;
		expect(l1Attributes).toMatchObject({
			hash: "0x345bdc4cde90d446b8c2e8eba88e8f075b8687ee1c29f4e4abc09814623ca905",
			typeHex: "0x7e",
			sourceHash:
				"0x89561730b98db9c4c174b501d1f6bd4d72522872c52e695f3b9964173442a0df",
			mint: 0n,
			value: 0n,
			ethValue: 0n,
		});
		expect(l1Attributes).not.toHaveProperty("ethTxValue");
		expect(nineFields).toMatchObject({
			hash: "0xbfd0d9821ba14e3498240ef2bfd30bcaf5941d3a8ff52791cf35944c4a8b86c8",
			sourceHash:
				"0x279e243e07b127222bfaf80d1dfd280ebb6ca276e88d791b43236e77000216e6",
			mint: 10000000000000000n, // 0.01 MNT
			value: 1000000000000000n, // 0.001 MNT
			ethValue: 0n,
		});
		expect(nineFields).not.toHaveProperty("ethTxValue");
		expect(ethValues).toMatchObject({
			hash: "0x6fc076e1a5c4c71beece8c3d68718f2a00ca55d9f5dee9dea2ca9aa834eb2e12",
			sourceHash:
				"0x97b230c621618558b873872f3e1aa4a49e0185d2531b2760408a22b169baad88",
			mint: 0n,
			value: 0n,
			ethValue: 1000000000000000n, // 0.001 ETH
			ethTxValue: 1000000000000n, // 0.000001 ETH
		});
		expect(allValues).toMatchObject({
			hash: "0xc237e6ca4456e0b2f7ffb315216362b666b9731e55ce74b2a8daf6c5241febea",
			sourceHash:
				"0xa6a34043c270f80d12e9dfbd3f18c8d76411331f12b687bdbf9494bf16e2b28c",
			mint: 1000000000000000n,
			value: 100000000000000n,
			ethValue: 1000000000000000n,
			ethTxValue: 1000000000000000n,
		});
		// Mantle nodes omit isSystemTx unless it is true.
		for (const tx of block.transactions)
			expect(tx).not.toHaveProperty("isSystemTx");
	});

	test("getBlock formats only deposits as deposits (Mantle block 104,032,712)", async () => {
		const { client } = clientFor({ eth_getBlockByNumber: mantleBlock });
		const block = await getBlock(client, {
			blockNumber: 104032712n,
			includeTransactions: true,
		});
		const [deposit, ...others] = block.transactions;
		expect(deposit).toMatchObject({
			type: "deposit",
			sourceHash:
				"0x6ccfa95761d597773582ef58b29c90a0895c372453e3ee33f041911deda48202",
			mint: 0n,
			ethValue: 0n,
		});
		expect(deposit).not.toHaveProperty("ethTxValue");
		expect(others.map((tx) => tx.type)).toEqual(["eip1559", "eip1559"]);
		for (const tx of others)
			for (const field of [
				"ethValue",
				"ethTxValue",
				"isSystemTx",
				"mint",
				"sourceHash",
			])
				expect(tx).not.toHaveProperty(field);
	});

	// The same Hoodi deposit read two ways. `block.transactions[8]` and
	// `mantleHoodiDepositTransaction` are the same transaction, so the block
	// formatter and the transaction formatter have to agree field by field.
	const depositShape = [
		"type",
		"sourceHash",
		"mint",
		"ethValue",
		"ethTxValue",
		"isSystemTx",
	] as const;

	test("getBlock and getTransaction format the same deposit identically", async () => {
		const { client: blockClient } = clientFor({
			eth_getBlockByNumber: mantleHoodiDepositBlock,
		});
		const block = await getBlock(blockClient, {
			blockNumber: 7220495n,
			includeTransactions: true,
		});
		const fromBlock = block.transactions.find(
			(tx) => tx.hash === mantleHoodiDepositTransaction.hash,
		);
		assert(fromBlock);

		const { client: txClient } = clientFor({
			eth_getTransactionByHash: mantleHoodiDepositTransaction,
		});
		const fromHash = await getTransaction(txClient, {
			hash: mantleHoodiDepositTransaction.hash,
		});

		for (const field of depositShape) {
			expect(field in fromBlock).toBe(field in fromHash);
			expect(fromBlock[field]).toBe(fromHash[field]);
		}
	});

	test("includeTransactions false keeps the node's hashes, and an empty block formats", async () => {
		const hashes = mantleHoodiDepositBlock.transactions.map((tx) => tx.hash);
		const { client, requests } = clientFor({
			eth_getBlockByNumber: {
				...mantleHoodiDepositBlock,
				transactions: hashes,
			},
		});
		const block = await getBlock(client, { blockNumber: 7220495n });
		expect(requests).toEqual([
			{ method: "eth_getBlockByNumber", params: ["0x6e2d0f", false] },
		]);
		expect(block.transactions).toEqual(hashes);
		expect(block.stateRoot).toBe(mantleHoodiDepositBlock.stateRoot);

		const { client: emptyClient } = clientFor({
			eth_getBlockByNumber: { ...mantleHoodiDepositBlock, transactions: [] },
		});
		const empty = await getBlock(emptyClient, {
			blockNumber: 7220495n,
			includeTransactions: true,
		});
		expect(empty.transactions).toEqual([]);
		expect(empty.stateRoot).toBe(block.stateRoot);
	});

	test("getTransaction keeps ethValue and ethTxValue (Mantle Hoodi)", async () => {
		const { client } = clientFor({
			eth_getTransactionByHash: mantleHoodiDepositTransaction,
		});
		const tx = await getTransaction(client, {
			hash: mantleHoodiDepositTransaction.hash,
		});
		assert(tx.type === "deposit");
		expect(tx).toMatchObject({
			sourceHash:
				"0x97b230c621618558b873872f3e1aa4a49e0185d2531b2760408a22b169baad88",
			mint: 0n,
			value: 0n,
			ethValue: 1000000000000000n,
			ethTxValue: 1000000000000n,
		});
		expect(tx).not.toHaveProperty("isSystemTx");
		// The formatted fields rebuild the on-chain transaction: with the
		// distinct ethValue and ethTxValue in their 10-field slots, the
		// serialization hashes to the node's transaction hash.
		const serialized = serializeTransaction({
			type: "deposit",
			sourceHash: tx.sourceHash,
			from: tx.from,
			to: tx.to,
			mint: tx.mint,
			value: tx.value,
			gas: tx.gas,
			isSystemTx: tx.isSystemTx,
			ethValue: tx.ethValue,
			ethTxValue: tx.ethTxValue,
			data: tx.input,
		});
		expect(keccak256(serialized)).toBe(tx.hash);
	});

	test("getTransaction and getBlock leave out an omitted isSystemTx and keep false and true", async () => {
		// Recorded from a Mantle node, which omits isSystemTx.
		const omitted = await formatDeposit(mantleHoodiDepositTransaction);
		expect(omitted).not.toHaveProperty("isSystemTx");
		for (const isSystemTx of [false, true]) {
			const tx = await formatDeposit({
				...mantleHoodiDepositTransaction,
				isSystemTx,
			});
			expect(tx.isSystemTx).toBe(isSystemTx);
		}
	});

	test("getTransaction and getBlock leave out an omitted mint and convert 0x0 and other values", async () => {
		const { mint: _mint, ...withoutMint } = mantleHoodiDepositTransaction;
		expect(await formatDeposit(withoutMint)).not.toHaveProperty("mint");
		for (const [mint, value] of [
			["0x0", 0n],
			["0x2386f26fc10000", 10000000000000000n], // 0.01 MNT
		] as const) {
			const tx = await formatDeposit({ ...withoutMint, mint });
			expect(tx.mint).toBe(value);
		}
	});
});
