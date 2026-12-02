import type { Client, Transport } from "viem";
import {
	ContractFunctionExecutionError,
	ContractFunctionRevertedError,
} from "viem";
import type { Account } from "viem";
import type { Chain, DeriveChain, GetChainParameter } from "viem";
import type { ErrorType } from "../errors/utils.js";
import { LatestL2OutputNotReadyError } from "../errors/withdrawal.js";
import type { GetContractAddressParameter } from "../types/contract.js";
import { wait } from "../utils/wait.js";
import {
	getL2Output,
	type GetL2OutputErrorType,
	type GetL2OutputParameters,
	type GetL2OutputReturnType,
} from "./getL2Output.js";
import {
	getTimeToNextL2Output,
	type GetTimeToNextL2OutputErrorType,
	type GetTimeToNextL2OutputParameters,
} from "./getTimeToNextL2Output.js";

export type WaitForNextL2OutputParameters<
	chain extends Chain | undefined = Chain | undefined,
	chainOverride extends Chain | undefined = Chain | undefined,
	_derivedChain extends Chain | undefined = DeriveChain<chain, chainOverride>,
> = GetChainParameter<chain, chainOverride> &
	GetContractAddressParameter<_derivedChain, "l2OutputOracle"> & {
		/**
		 * The buffer to account for discrepancies between non-deterministic time intervals.
		 * @default 1.1
		 */
		intervalBuffer?:
			| GetTimeToNextL2OutputParameters["intervalBuffer"]
			| undefined;
		l2BlockNumber: bigint;
		/**
		 * Polling frequency (in ms). Defaults to Client's pollingInterval config.
		 * @default client.pollingInterval
		 */
		pollingInterval?: number | undefined;
	};
export type WaitForNextL2OutputReturnType = GetL2OutputReturnType;
export type WaitForNextL2OutputErrorType =
	| GetL2OutputErrorType
	| GetTimeToNextL2OutputErrorType
	| ErrorType;

/**
 * Returns the L2 output that covers `l2BlockNumber`. If the latest output
 * already covers it, returns that output at once. Otherwise estimates the time
 * to the next output once, waits for it, then checks again every
 * `pollingInterval` until an output covers the block.
 *
 * @param client - Client to use
 * @param parameters - {@link WaitForNextL2OutputParameters}
 * @returns The L2 output. {@link WaitForNextL2OutputReturnType}
 */
export async function waitForNextL2Output<
	chain extends Chain | undefined,
	account extends Account | undefined,
	chainOverride extends Chain | undefined = undefined,
>(
	client: Client<Transport, chain, account>,
	parameters: WaitForNextL2OutputParameters<chain, chainOverride>,
): Promise<WaitForNextL2OutputReturnType> {
	const { pollingInterval = client.pollingInterval } = parameters;

	try {
		return await getL2Output(client, parameters as GetL2OutputParameters);
	} catch (e) {
		const error = e as GetL2OutputErrorType;
		// Only "not covered yet" is worth waiting for: the latest output is below
		// the block (latest strategy), or the block has not been proposed
		// (earliest strategy). RPC and configuration errors, and other reverts, go
		// straight back to the caller.
		if (
			!(error instanceof LatestL2OutputNotReadyError) &&
			!isNotProposedYet(error)
		) {
			throw error;
		}
	}

	const { seconds } = await getTimeToNextL2Output(client, parameters);
	await wait(seconds * 1000);

	for (;;) {
		try {
			return await getL2Output(client, parameters as GetL2OutputParameters);
		} catch (e) {
			const error = e as GetL2OutputErrorType;
			// Keep polling while no committed output covers the block yet
			// (latest strategy) or the oracle reverts (earliest strategy);
			// bail on any other error.
			if (
				!(error instanceof LatestL2OutputNotReadyError) &&
				!(error.cause instanceof ContractFunctionRevertedError)
			) {
				throw error;
			}
		}
		await wait(pollingInterval);
	}
}

/**
 * Whether `getL2OutputIndexAfter` (earliest strategy) reverted because the
 * block has not been proposed yet. The reason comes from the ABI-encoded
 * Error(string) data or, when the RPC returns no data, from the error message,
 * which may start with "execution reverted: ".
 */
function isNotProposedYet(error: GetL2OutputErrorType) {
	if (
		!(error instanceof ContractFunctionExecutionError) ||
		error.functionName !== "getL2OutputIndexAfter" ||
		!(error.cause instanceof ContractFunctionRevertedError)
	) {
		return false;
	}
	const { data, reason } = error.cause;
	const text = data
		? data.args?.[0]
		: reason?.replace(/^execution reverted: /, "");
	return (
		text ===
		"L2OutputOracle: cannot get output for a block that has not been proposed"
	);
}
