import {
	defineBlock,
	defineTransaction,
	defineTransactionReceipt,
	formatTransaction,
	hexToBigInt,
	hexToNumber,
} from "viem";
import type { ChainFormatters } from "viem";
import type { RpcTransaction } from "viem";
import type { OpStackBlock, OpStackRpcBlock } from "./types/block.js";
import type {
	OpStackRpcTransaction,
	OpStackRpcTransactionReceipt,
	OpStackTransaction,
	OpStackTransactionReceipt,
} from "./types/transaction.js";

export const formatters = {
	block: /*#__PURE__*/ defineBlock({
		format(args: OpStackRpcBlock): OpStackBlock {
			const transactions = args.transactions?.map((transaction) => {
				if (typeof transaction === "string") return transaction;
				const formatted = formatTransaction(
					transaction as RpcTransaction,
				) as OpStackTransaction;
				if (formatted.typeHex === "0x7e") {
					formatted.isSystemTx = transaction.isSystemTx;
					if (transaction.ethValue !== undefined) {
						formatted.ethValue = hexToBigInt(transaction.ethValue);
					}
					if (transaction.ethTxValue !== undefined) {
						formatted.ethTxValue = hexToBigInt(transaction.ethTxValue);
					}
					formatted.mint = transaction.mint
						? hexToBigInt(transaction.mint)
						: undefined;
					formatted.sourceHash = transaction.sourceHash;
					formatted.type = "deposit";
				}
				return formatted;
			});
			return {
				transactions,
				stateRoot: args.stateRoot,
			} as OpStackBlock;
		},
	}),
	transaction: /*#__PURE__*/ defineTransaction({
		format(args: OpStackRpcTransaction): OpStackTransaction {
			const transaction = {} as OpStackTransaction;
			if (args.type === "0x7e") {
				transaction.isSystemTx = args.isSystemTx;
				if (args.ethValue !== undefined) {
					transaction.ethValue = hexToBigInt(args.ethValue);
				}
				if (args.ethTxValue !== undefined) {
					transaction.ethTxValue = hexToBigInt(args.ethTxValue);
				}
				transaction.mint = args.mint ? hexToBigInt(args.mint) : undefined;
				transaction.sourceHash = args.sourceHash;
				transaction.type = "deposit";
			}
			return transaction;
		},
	}),
	transactionReceipt: /*#__PURE__*/ defineTransactionReceipt({
		format(args: OpStackRpcTransactionReceipt): OpStackTransactionReceipt {
			return {
				// Each field is added only when the node returns it ("0x0" is truthy),
				// so a missing field is never reported as zero.
				...(args.depositNonce
					? { depositNonce: hexToBigInt(args.depositNonce) }
					: {}),
				...(args.depositReceiptVersion
					? { depositReceiptVersion: hexToNumber(args.depositReceiptVersion) }
					: {}),
				...(args.l1BaseFeeScalar
					? { l1BaseFeeScalar: hexToBigInt(args.l1BaseFeeScalar) }
					: {}),
				...(args.l1BlobBaseFee
					? { l1BlobBaseFee: hexToBigInt(args.l1BlobBaseFee) }
					: {}),
				...(args.l1BlobBaseFeeScalar
					? { l1BlobBaseFeeScalar: hexToNumber(args.l1BlobBaseFeeScalar) }
					: {}),
				...(args.operatorFeeScalar
					? { operatorFeeScalar: hexToNumber(args.operatorFeeScalar) }
					: {}),
				...(args.operatorFeeConstant
					? { operatorFeeConstant: hexToBigInt(args.operatorFeeConstant) }
					: {}),
				...(args.tokenRatio
					? { tokenRatio: hexToBigInt(args.tokenRatio) }
					: {}),
				...(args.daFootprintGasScalar
					? { daFootprintGasScalar: hexToNumber(args.daFootprintGasScalar) }
					: {}),
				l1GasPrice: args.l1GasPrice ? hexToBigInt(args.l1GasPrice) : null,
				l1GasUsed: args.l1GasUsed ? hexToBigInt(args.l1GasUsed) : null,
				l1Fee: args.l1Fee ? hexToBigInt(args.l1Fee) : null,
				l1FeeScalar: args.l1FeeScalar ? Number(args.l1FeeScalar) : null,
			} as OpStackTransactionReceipt;
		},
	}),
} as const satisfies ChainFormatters;
