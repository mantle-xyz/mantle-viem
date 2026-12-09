import { fromRlp, keccak256, parseEther } from "viem";
import { describe, expect, test } from "vitest";
import { parseTransaction } from "./parsers.js";
import { serializeTransaction } from "./serializers.js";
import type { TransactionSerializableDeposit } from "./types/transaction.js";

// The real deposit from serializers.test.ts ("e2e", L2 hash 0xb4458774...), with
// mint, value, ethValue and ethTxValue set to distinct amounts so that moving
// any field changes the encoding. The expected hashes were computed
// independently with foundry (`cast to-rlp` + `cast keccak`).
const deposit = {
	type: "deposit",
	sourceHash:
		"0x635b2d77d1cd913eb3ccb4ae7749234a79b618e4726093677f1a05bbf9ac7c80",
	from: "0x48ebc5312e31adb8bb0802fc72ca84da5cdfdc5d",
	to: "0x4200000000000000000000000000000000000007",
	mint: parseEther("1"),
	value: parseEther("2"),
	gas: 591926n,
	ethValue: parseEther("3"),
	data: "0xff8daf15000100000000000000000000000000000000000000000000000000000000f75f00000000000000000000000021f308067241b2028503c07bd7cb3751ffab0fb2000000000000000000000000420000000000000000000000000000000000001000000000000000000000000000000000000000000000002b5e3af16b1880000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000030d4000000000000000000000000000000000000000000000000000000000000000e000000000000000000000000000000000000000000000000000000000000000a4f407a99e0000000000000000000000001dae2593c1ea98840882e8c7c4b0509415aff1c10000000000000000000000001dae2593c1ea98840882e8c7c4b0509415aff1c100000000000000000000000000000000000000000000002b5e3af16b188000000000000000000000000000000000000000000000000000000000000000000080000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000",
} as const satisfies TransactionSerializableDeposit;

// Mantle DepositTx field order: sourceHash, from, to, mint, value, gas,
// isSystemTx, ethValue, data, then the optional ethTxValue.
const nineFields = [
	deposit.sourceHash,
	deposit.from,
	deposit.to,
	"0x0de0b6b3a7640000", // mint: 1 MNT
	"0x1bc16d674ec80000", // value: 2 MNT
	"0x090836", // gas: 591926
	"0x", // isSystemTx: false
	"0x29a2241af62c0000", // ethValue: 3 ETH
	deposit.data,
];

function rlpFields(serialized: `0x${string}`) {
	expect(serialized.slice(0, 4)).toBe("0x7e");
	return fromRlp(`0x${serialized.slice(4)}`, "hex");
}

describe("deposit encoding", () => {
	test("9 fields when ethTxValue is not set", () => {
		const serialized = serializeTransaction(deposit);
		expect(rlpFields(serialized)).toEqual(nineFields);
		expect(keccak256(serialized)).toBe(
			"0xfd2f4b2f03c2f695a6944aa280fa9b59699b2634fee650d0e1094ec7ef65b11d",
		);
		expect(parseTransaction(serialized)).toEqual(deposit);
	});

	test("10 fields: ethTxValue is appended after data", () => {
		const tx = {
			...deposit,
			ethTxValue: parseEther("4"),
		} as const satisfies TransactionSerializableDeposit;
		const serialized = serializeTransaction(tx);
		expect(rlpFields(serialized)).toEqual([
			...nineFields,
			"0x3782dace9d900000", // ethTxValue: 4 ETH
		]);
		expect(keccak256(serialized)).toBe(
			"0x6689763c1fc813a78672e6a04e38189c718378de20ea65411286711e3bd0e6d3",
		);
		expect(parseTransaction(serialized)).toEqual(tx);
	});
});
