import type {
	Account,
	Address,
	Chain,
	Client,
	DeriveChain,
	GetChainParameter,
	Transport,
} from "viem";
import { ContractFunctionRevertedError } from "viem";
import { readContract, type ReadContractErrorType } from "viem/actions";
import type { ErrorType } from "../errors/utils.js";

import type { TransactionReceipt } from "viem";
import type { OneOf } from "viem";
import { portal2Abi, portalAbi } from "../abis.js";
import {
	InvalidWithdrawalLogIndexError,
	type InvalidWithdrawalLogIndexErrorType,
	LatestL2OutputNotReadyError,
	ReceiptContainsNoWithdrawalsError,
	type ReceiptContainsNoWithdrawalsErrorType,
} from "../errors/withdrawal.js";
import type { TargetChain } from "../types/chain.js";
import type { GetContractAddressParameter } from "../types/contract.js";
import type { Withdrawal } from "../types/withdrawal.js";
import {
	getWithdrawals,
	type GetWithdrawalsErrorType,
} from "../utils/getWithdrawals.js";
import {
	getL2Output,
	type GetL2OutputErrorType,
	type GetL2OutputParameters,
} from "./getL2Output.js";
import {
	getPortalVersion,
	type GetPortalVersionParameters,
} from "./getPortalVersion.js";
import {
	getTimeToFinalize,
	type GetTimeToFinalizeErrorType,
	type GetTimeToFinalizeParameters,
} from "./getTimeToFinalize.js";

export type GetWithdrawalStatusParameters<
	chain extends Chain | undefined = Chain | undefined,
	chainOverride extends Chain | undefined = Chain | undefined,
	_derivedChain extends Chain | undefined = DeriveChain<chain, chainOverride>,
> = GetChainParameter<chain, chainOverride> &
	OneOf<
		GetContractAddressParameter<_derivedChain, "l2OutputOracle" | "portal">
	> & {
		/**
		 * The relative index of the withdrawal in the transaction receipt logs:
		 * the 0-based position among the receipt's `MessagePassed` withdrawals
		 * (`1` selects the second one), not the raw log index.
		 * @default 0
		 */
		logIndex?: number | undefined;
		receipt: TransactionReceipt;
		/**
		 * For pre-Tectonic withdrawals, use `buildMigratedWithdrawal` with
		 * `legacyTxHash: receipt.transactionHash`. The caller must ensure that the
		 * withdrawal and receipt refer to the same L2 transaction.
		 * Only used when the receipt has no `MessagePassed` event and `logIndex`
		 * is 0 (the default).
		 */
		withdrawal?: Withdrawal | undefined;
	};
export type GetWithdrawalStatusReturnType =
	| "waiting-to-prove"
	| "ready-to-prove"
	| "waiting-to-finalize"
	| "ready-to-finalize"
	| "finalized";

export type GetWithdrawalStatusErrorType =
	| GetL2OutputErrorType
	| GetTimeToFinalizeErrorType
	| GetWithdrawalsErrorType
	| InvalidWithdrawalLogIndexErrorType
	| ReadContractErrorType
	| ReceiptContainsNoWithdrawalsErrorType
	| ErrorType;

/**
 * @param client - Client to use
 * @param parameters - {@link GetWithdrawalStatusParameters}
 * @returns Status of the withdrawal. {@link GetWithdrawalStatusReturnType}
 */
export async function getWithdrawalStatus<
	chain extends Chain | undefined,
	account extends Account | undefined,
	chainOverride extends Chain | undefined = undefined,
>(
	client: Client<Transport, chain, account>,
	parameters: GetWithdrawalStatusParameters<chain, chainOverride>,
): Promise<GetWithdrawalStatusReturnType> {
	const {
		chain = client.chain,
		logIndex = 0,
		receipt,
		targetChain: targetChain_,
	} = parameters;

	const targetChain = targetChain_ as unknown as TargetChain;

	const portalAddress = (() => {
		if (parameters.portalAddress) return parameters.portalAddress;
		if (chain) return targetChain.contracts.portal[chain.id].address;
		return Object.values(targetChain.contracts.portal)[0].address;
	})();

	const withdrawal = (() => {
		const withdrawals = getWithdrawals(receipt);
		// Fall back to a caller-supplied withdrawal only when the receipt has no
		// `MessagePassed` event (migrated / pre-Tectonic withdrawals, reconstructed
		// via `buildMigratedWithdrawal`) and the default withdrawal is selected.
		if (withdrawals.length === 0 && logIndex === 0) {
			if (parameters.withdrawal) return parameters.withdrawal;
			throw new ReceiptContainsNoWithdrawalsError({
				hash: receipt.transactionHash,
			});
		}
		// Checked before indexing: as array keys, JavaScript values such as "1",
		// 1n or "length" would also return something.
		if (
			!Number.isInteger(logIndex) ||
			logIndex < 0 ||
			logIndex >= withdrawals.length
		) {
			throw new InvalidWithdrawalLogIndexError({
				count: withdrawals.length,
				hash: receipt.transactionHash,
				logIndex,
			});
		}
		return withdrawals[logIndex]!;
	})();

	const portalVersion = await getPortalVersion(
		client,
		parameters as GetPortalVersionParameters,
	);

	// Legacy (Portal < v3)
	if (portalVersion.major < 3) {
		const [outputResult, proveResult, finalizedResult, timeToFinalizeResult] =
			await Promise.allSettled([
				getL2Output(client, {
					...parameters,
					l2BlockNumber: receipt.blockNumber,
				} as GetL2OutputParameters),
				readContract(client, {
					abi: portalAbi,
					address: portalAddress,
					functionName: "provenWithdrawals",
					args: [withdrawal.withdrawalHash],
				}),
				readContract(client, {
					abi: portalAbi,
					address: portalAddress,
					functionName: "finalizedWithdrawals",
					args: [withdrawal.withdrawalHash],
				}),
				getTimeToFinalize(client, {
					...parameters,
					withdrawalHash: withdrawal.withdrawalHash,
				} as GetTimeToFinalizeParameters),
			]);

		// If the L2 Output is not processed yet (ie. the actions throws), this means
		// that the withdrawal is not ready to prove.
		if (outputResult.status === "rejected") {
			const error = outputResult.reason as GetL2OutputErrorType;
			if (
				error instanceof LatestL2OutputNotReadyError ||
				(error.cause instanceof ContractFunctionRevertedError &&
					error.cause.data?.args?.[0] ===
						"L2OutputOracle: cannot get output for a block that has not been proposed")
			) {
				return "waiting-to-prove";
			}
			throw error;
		}
		if (proveResult.status === "rejected") throw proveResult.reason;
		if (finalizedResult.status === "rejected") throw finalizedResult.reason;
		if (timeToFinalizeResult.status === "rejected") {
			throw timeToFinalizeResult.reason;
		}

		const [_, proveTimestamp] = proveResult.value;
		if (!proveTimestamp) return "ready-to-prove";

		const finalized = finalizedResult.value;
		if (finalized) return "finalized";

		const { seconds } = timeToFinalizeResult.value;
		return seconds > 0 ? "waiting-to-finalize" : "ready-to-finalize";
	}

	// The finalized state does not depend on the proof submitter, so it is read
	// concurrently with it. Its rejection is read from the settled result below.
	const finalized = readContract(client, {
		abi: portal2Abi,
		address: portalAddress,
		functionName: "finalizedWithdrawals",
		args: [withdrawal.withdrawalHash],
	});
	finalized.catch(() => {});

	let proofSubmitter: Address;
	try {
		const numProofSubmitters = await readContract(client, {
			abi: portal2Abi,
			address: portalAddress,
			functionName: "numProofSubmitters",
			args: [withdrawal.withdrawalHash],
		}).catch(fallbackIfReverted(1n));

		// Without proof submitters, the withdrawal is unproven, so the sender is
		// checked.
		proofSubmitter =
			numProofSubmitters === 0n
				? withdrawal.sender
				: await readContract(client, {
						abi: portal2Abi,
						address: portalAddress,
						functionName: "proofSubmitters",
						args: [withdrawal.withdrawalHash, numProofSubmitters - 1n],
					}).catch(fallbackIfReverted(withdrawal.sender));
	} catch (error) {
		if (await finalized.catch(() => false)) return "finalized";
		throw error;
	}

	const [checkWithdrawalResult, finalizedResult] = await Promise.allSettled([
		readContract(client, {
			abi: portal2Abi,
			address: portalAddress,
			functionName: "checkWithdrawal",
			args: [withdrawal.withdrawalHash, proofSubmitter],
		}),
		finalized,
	]);

	if (finalizedResult.status === "fulfilled" && finalizedResult.value) {
		return "finalized";
	}

	if (checkWithdrawalResult.status === "rejected") {
		const error = checkWithdrawalResult.reason as ReadContractErrorType;
		if (error.cause instanceof ContractFunctionRevertedError) {
			const errorMessage = error.cause.data?.args?.[0];
			if (
				errorMessage === "OptimismPortal: invalid game type" ||
				errorMessage === "OptimismPortal: withdrawal has not been proven yet" ||
				errorMessage ===
					"OptimismPortal: withdrawal has not been proven by proof submitter address yet"
			) {
				return "ready-to-prove";
			}
			if (
				errorMessage ===
					"OptimismPortal: proven withdrawal has not matured yet" ||
				errorMessage ===
					"OptimismPortal: output proposal has not been finalized yet" ||
				errorMessage === "OptimismPortal: output proposal in air-gap"
			) {
				return "waiting-to-finalize";
			}

			if (error.cause.data?.errorName === "InvalidGameType") {
				return "ready-to-prove";
			}
		}
		throw checkWithdrawalResult.reason;
	}
	if (finalizedResult.status === "rejected") throw finalizedResult.reason;

	return "ready-to-finalize";
}

/** Uses `fallback` when the portal reverts, and rethrows transport and other read errors. */
function fallbackIfReverted<const fallback>(fallback: fallback) {
	return (error: ReadContractErrorType) => {
		if (error.cause instanceof ContractFunctionRevertedError) return fallback;
		throw error;
	};
}
