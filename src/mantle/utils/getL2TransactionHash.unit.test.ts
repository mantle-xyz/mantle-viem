import { encodePacked, parseEther } from "viem";
import { expect, test } from "vitest";
import { getL2TransactionHash } from "./getL2TransactionHash.js";
import { opaqueDataToDepositData } from "./opaqueDataToDepositData.js";

// The real `TransactionDeposited` log from getL2TransactionHash.test.ts
// ("default", L2 hash 0x37824efe...), with the four amounts in its opaque data
// set to distinct non-zero values, which makes the L2 deposit a 10-field one.
// The expected hash was computed independently with foundry (source hash via
// `cast keccak`, then `cast to-rlp` + `cast keccak`).
const amounts = {
	mint: parseEther("1"),
	value: parseEther("2"),
	ethValue: parseEther("3"),
	ethTxValue: parseEther("4"),
};
const gas = 593078n;
const data =
	"0xff8daf15000100000000000000000000000000000000000000000000000000000000390700000000000000000000000095fc37a27a2f68e3a647cdc081f0a89bb47c30120000000000000000000000004200000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000030d4000000000000000000000000000000000000000000000000000000000000000e000000000000000000000000000000000000000000000000000000000000000e40166a07a000000000000000000000000cda86a272531e8640cd7f1a92c01839911b90bb0000000000000000000000000d5f7838f5c461feff7fe49ea5ebaf7728bb0adfa0000000000000000000000008bb820c251ac194ca770f9f0cdc12b76354e3de60000000000000000000000008bb820c251ac194ca770f9f0cdc12b76354e3de600000000000000000000000000000000000000000000000002a98df2e085d07700000000000000000000000000000000000000000000000000000000000000c0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000";

// Mantle OptimismPortal packs: mntValue (mint), mntTxValue (value),
// msg.value (ethValue), ethTxValue, gasLimit, isCreation, data.
const opaqueData = encodePacked(
	["uint256", "uint256", "uint256", "uint256", "uint64", "bool", "bytes"],
	[
		amounts.mint,
		amounts.value,
		amounts.ethValue,
		amounts.ethTxValue,
		gas,
		false,
		data,
	],
);

test("10-field deposit: opaque data amounts and L2 hash", () => {
	expect(opaqueDataToDepositData(opaqueData)).toEqual({
		...amounts,
		gas,
		isCreation: false,
		data,
	});

	const log = {
		args: {
			from: "0x787b795fE6e43C17C668de16730C3f690fEB8231",
			opaqueData,
			to: "0x4200000000000000000000000000000000000007",
			version: 1n,
		},
		blockHash:
			"0x3ad08d99607d6b04df5ea332759f2835fa3396943965c47bbd3a65da4384f366",
		eventName: "TransactionDeposited",
		logIndex: 262,
	} as const;
	expect(getL2TransactionHash({ log: log as any })).toBe(
		"0x97a3f9fa3d2b0584eb01b8b8eb69891ebe545a465d54ec4424e86d717c12385b",
	);
});
