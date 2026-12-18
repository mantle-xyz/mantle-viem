import type { Address } from "viem";

import type { Client, Transport } from "viem";
import type { Account } from "viem";
import type { Chain, DeriveChain, GetChainParameter } from "viem";
import type { UnionEvaluate, UnionOmit } from "viem";
import {
	estimateContractGas,
	type EstimateContractGasErrorType,
	type EstimateContractGasParameters,
} from "viem/actions";
import type { FormattedTransactionRequest } from "viem/utils";
import { l2StandardBridge } from "../abis.js";
import { contracts } from "../contracts.js";
import type { ErrorType } from "../errors/utils.js";
import type { GetAccountParameter } from "../types/account.js";
import type { InitiateERC20WithdrawalRequest } from "../types/withdrawal.js";
import { parseInitWithdrawRequest } from "../utils/parseInitWithdrawRequest.js";

export type EstimateInitiateERC20WithdrawalGasParameters<
	chain extends Chain | undefined = Chain | undefined,
	account extends Account | undefined = Account | undefined,
	chainOverride extends Chain | undefined = Chain | undefined,
	///
	derivedChain extends Chain | undefined = DeriveChain<chain, chainOverride>,
> = UnionEvaluate<
	UnionOmit<
		FormattedTransactionRequest<derivedChain>,
		| "accessList"
		| "data"
		| "from"
		| "gas"
		| "gasPrice"
		| "to"
		| "type"
		| "value"
	>
> &
	GetAccountParameter<account, Account | Address> &
	GetChainParameter<chain, chainOverride> & {
		/** L2 transaction request. */
		request: InitiateERC20WithdrawalRequest;
		/**
		 * Optional L2 transaction gas limit passed to viem's `estimateContractGas`.
		 * Viem may omit it from the RPC request.
		 */
		gas?: bigint | undefined;
	};

export type {
	EstimateInitiateERC20WithdrawalGasParameters as EstimateInitiateWithdrawalERC20GasParameters,
};

export type EstimateInitiateERC20WithdrawalGasReturnType = bigint;

export type EstimateInitiateERC20WithdrawalGasErrorType =
	| EstimateContractGasErrorType
	| ErrorType;

/**
 * @param client - Client to use
 * @param parameters - {@link EstimateInitiateERC20WithdrawalGasParameters}
 * @returns Estimated gas units for initiating the withdrawal on L2. {@link EstimateInitiateERC20WithdrawalGasReturnType}
 */
export async function estimateInitiateERC20WithdrawalGas<
	chain extends Chain | undefined,
	account extends Account | undefined,
	chainOverride extends Chain | undefined = undefined,
>(
	client: Client<Transport, chain, account>,
	parameters: EstimateInitiateERC20WithdrawalGasParameters<
		chain,
		account,
		chainOverride
	>,
) {
	const {
		account,
		chain = client.chain,
		gas,
		maxFeePerGas,
		maxPriorityFeePerGas,
		nonce,
		request: { amount, l2Token, to },
	} = parameters;

	const { functionName, args } = parseInitWithdrawRequest({
		type: "erc20",
		l2Token,
		amount,
		to,
	});

	const params = {
		account,
		abi: l2StandardBridge,
		address: contracts.l2StandardBridge.address,
		functionName,
		args,
		gas,
		maxFeePerGas,
		maxPriorityFeePerGas,
		nonce,
		// TODO: Not sure `chain` is necessary since it's not used downstream
		// in `estimateContractGas` or `estimateGas`
		// @ts-ignore
		chain,
	} satisfies EstimateContractGasParameters<
		typeof l2StandardBridge,
		typeof functionName
	>;
	return estimateContractGas(client, params as any);
}

/** @deprecated Use `estimateInitiateERC20WithdrawalGas` instead. */
export const estimateInitiateERC20Withdrawal =
	estimateInitiateERC20WithdrawalGas;
