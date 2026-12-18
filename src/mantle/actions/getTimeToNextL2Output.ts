import type { Account, Client, Transport } from "viem";
import type { Chain, DeriveChain, GetChainParameter } from "viem";
import {
	multicall,
	type MulticallErrorType,
	readContract,
	type ReadContractErrorType,
} from "viem/actions";
import { l2OutputOracleAbi } from "../abis.js";
import type { ErrorType } from "../errors/utils.js";
import type { GetContractAddressParameter } from "../types/contract.js";

export type GetTimeToNextL2OutputParameters<
	chain extends Chain | undefined = Chain | undefined,
	chainOverride extends Chain | undefined = Chain | undefined,
	_derivedChain extends Chain | undefined = DeriveChain<chain, chainOverride>,
> = GetChainParameter<chain, chainOverride> &
	GetContractAddressParameter<_derivedChain, "l2OutputOracle"> & {
		/**
		 * The buffer to account for discrepancies between non-deterministic time intervals.
		 * @default 1.1
		 */
		intervalBuffer?: number | undefined;
		l2BlockNumber: bigint;
	};
export type GetTimeToNextL2OutputReturnType = {
	/** The interval (in seconds) between L2 outputs. */
	interval: number;
	/**
	 * Estimated seconds until an L2 output covering `l2BlockNumber` is submitted.
	 * `0` if the latest L2 output already covers it (its block number is greater
	 * than or equal to `l2BlockNumber`). Also `0` when the local clock is behind
	 * the latest output's L1 timestamp, in which case `0` does not guarantee the
	 * block is covered.
	 */
	seconds: number;
	/**
	 * Estimated timestamp of that L2 output.
	 * `undefined` when `seconds` is `0`.
	 */
	timestamp?: number | undefined;
};
export type GetTimeToNextL2OutputErrorType =
	| MulticallErrorType
	| ReadContractErrorType
	| ErrorType;

/**
 * @param client - Client to use
 * @param parameters - {@link GetTimeToNextL2OutputParameters}
 * @returns The output interval, estimated wait, and optional timestamp for an
 * L2 output covering the requested block. {@link GetTimeToNextL2OutputReturnType}
 */
export async function getTimeToNextL2Output<
	chain extends Chain | undefined,
	account extends Account | undefined,
	chainOverride extends Chain | undefined = undefined,
>(
	client: Client<Transport, chain, account>,
	parameters: GetTimeToNextL2OutputParameters<chain, chainOverride>,
): Promise<GetTimeToNextL2OutputReturnType> {
	const {
		intervalBuffer = 1.1,
		chain = client.chain,
		l2BlockNumber,
		targetChain,
	} = parameters;

	const l2OutputOracleAddress = (() => {
		if (parameters.l2OutputOracleAddress) {
			return parameters.l2OutputOracleAddress;
		}
		if (chain) return targetChain!.contracts.l2OutputOracle[chain.id].address;
		return Object.values(targetChain!.contracts.l2OutputOracle)[0].address;
	})();

	const [latestOutputIndex, blockTime, blockInterval] = await multicall(
		client,
		{
			allowFailure: false,
			contracts: [
				{
					abi: l2OutputOracleAbi,
					address: l2OutputOracleAddress,
					functionName: "latestOutputIndex",
				},
				{
					abi: l2OutputOracleAbi,
					address: l2OutputOracleAddress,
					functionName: "L2_BLOCK_TIME",
				},
				{
					abi: l2OutputOracleAbi,
					address: l2OutputOracleAddress,
					functionName: "SUBMISSION_INTERVAL",
				},
			],
		},
	);
	const latestOutput = await readContract(client, {
		abi: l2OutputOracleAbi,
		address: l2OutputOracleAddress,
		functionName: "getL2Output",
		args: [latestOutputIndex],
	});
	const latestOutputTimestamp = Number(latestOutput.timestamp) * 1000;

	const interval = Number(blockInterval * blockTime);
	const intervalWithBuffer = Math.ceil(interval * intervalBuffer);

	const now = Date.now();

	const seconds = (() => {
		// If the current timestamp is lesser than the latest L2 output timestamp,
		// then we assume that the L2 output has already been submitted.
		if (now < latestOutputTimestamp) return 0;

		// If the latest L2 output covers the provided L2 block number (an output
		// covers every block up to and including its own block number), then the
		// L2 output has already been submitted.
		if (latestOutput.l2BlockNumber >= l2BlockNumber) return 0;

		// elapsedBlocks > 0 here.
		const elapsedBlocks = Number(l2BlockNumber - latestOutput.l2BlockNumber);

		const elapsed = Math.ceil((now - latestOutputTimestamp) / 1000);
		const secondsToNextOutput =
			intervalWithBuffer - (elapsed % intervalWithBuffer);
		// The next output covers (latest, latest + interval], so a block exactly on
		// an output boundary is covered by that output, not by the one after it.
		const outputsAfterNext =
			Math.ceil(elapsedBlocks / Number(blockInterval)) - 1;
		return outputsAfterNext * intervalWithBuffer + secondsToNextOutput;
	})();

	const timestamp = seconds > 0 ? now + seconds * 1000 : undefined;

	return { interval, seconds, timestamp };
}
