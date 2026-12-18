import { createPublicClient } from "viem";
import { expect, expectTypeOf, test } from "vitest";
import { createRecordingTransport } from "~test/src/recordingTransport.js";
import { mantle } from "../chains/index.js";
import { publicActionsL2 } from "../decorators/publicL2.js";
import {
	estimateInitiateERC20Withdrawal,
	estimateInitiateERC20WithdrawalGas,
	type EstimateInitiateERC20WithdrawalGasParameters,
	type EstimateInitiateWithdrawalERC20GasParameters,
} from "./estimateInitiateERC20WithdrawalGas.js";

test("the legacy ERC20 action and parameter type remain aliases", () => {
	expect(estimateInitiateERC20Withdrawal).toBe(
		estimateInitiateERC20WithdrawalGas,
	);
	expectTypeOf<EstimateInitiateWithdrawalERC20GasParameters>().toEqualTypeOf<EstimateInitiateERC20WithdrawalGasParameters>();
});

test("both ERC20 gas methods issue the same single estimate request", async () => {
	const { transport, requests } = createRecordingTransport({
		eth_estimateGas: "0x186a0",
	});
	const client = createPublicClient({ chain: mantle, transport }).extend(
		publicActionsL2(),
	);
	const args = {
		account: "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266",
		request: {
			l2Token: "0x9EF6f9160Ba00B6621e5CB3217BB8b54a92B2828",
			amount: 123n,
		},
	} as const;
	expectTypeOf(client.estimateInitiateERC20WithdrawalGas).toEqualTypeOf(
		client.estimateInitiateERC20Withdrawal,
	);
	expect(await client.estimateInitiateERC20Withdrawal(args)).toBe(100_000n);
	expect(requests).toHaveLength(1);
	expect(requests[0].method).toBe("eth_estimateGas");
	expect(await client.estimateInitiateERC20WithdrawalGas(args)).toBe(100_000n);
	expect(requests).toHaveLength(2);
	expect(requests[1]).toEqual(requests[0]);
});
