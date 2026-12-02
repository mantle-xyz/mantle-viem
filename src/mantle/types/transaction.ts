import type { FeeValuesEIP1559 } from "viem";
import type { Hex } from "viem";
import type {
	Index,
	Quantity,
	RpcTransaction as RpcTransaction_,
	RpcTransactionReceipt,
} from "viem";
import type {
	Transaction as Transaction_,
	TransactionBase,
	TransactionReceipt,
	TransactionSerializable,
	TransactionSerializableBase,
	TransactionSerialized,
	TransactionType,
} from "viem";
import type { OneOf } from "viem";

type RpcTransaction<pending extends boolean = boolean> =
	RpcTransaction_<pending> & {
		ethValue?: undefined;
		ethTxValue?: undefined;
		isSystemTx?: undefined;
		mint?: undefined;
		sourceHash?: undefined;
	};

export type OpStackRpcDepositTransaction<pending extends boolean = boolean> =
	Omit<TransactionBase<Quantity, Index, pending>, "typeHex"> &
		FeeValuesEIP1559<Quantity> & {
			ethValue?: Hex | undefined;
			ethTxValue?: Hex | undefined;
			isSystemTx?: boolean | undefined;
			mint?: Hex | undefined;
			sourceHash: Hex;
			type: "0x7e";
		};
export type OpStackRpcTransaction<pending extends boolean = boolean> = OneOf<
	RpcTransaction<pending> | OpStackRpcDepositTransaction<pending>
>;

export type OpStackRpcTransactionReceiptOverrides = {
	depositNonce?: Quantity | undefined;
	depositReceiptVersion?: Quantity | undefined;
	l1GasPrice: Hex | null;
	l1GasUsed: Hex | null;
	l1Fee: Hex | null;
	l1FeeScalar: `${number}` | null;
	l1BaseFeeScalar?: Quantity | undefined;
	l1BlobBaseFee?: Quantity | undefined;
	l1BlobBaseFeeScalar?: Quantity | undefined;
	operatorFeeScalar?: Quantity | undefined;
	operatorFeeConstant?: Quantity | undefined;
	tokenRatio?: Quantity | undefined;
	daFootprintGasScalar?: Quantity | undefined;
};
export type OpStackRpcTransactionReceipt = RpcTransactionReceipt &
	OpStackRpcTransactionReceiptOverrides;

type Transaction<pending extends boolean = boolean> = Transaction_<
	bigint,
	number,
	pending
> & {
	ethValue?: undefined;
	ethTxValue?: undefined;
	isSystemTx?: undefined;
	mint?: undefined;
	sourceHash?: undefined;
};

export type OpStackDepositTransaction<pending extends boolean = boolean> =
	TransactionBase<bigint, number, pending> &
		FeeValuesEIP1559 & {
			ethValue?: bigint | undefined;
			ethTxValue?: bigint | undefined;
			isSystemTx?: boolean;
			mint?: bigint | undefined;
			sourceHash: Hex;
			type: "deposit";
		};

export type OpStackTransaction<pending extends boolean = boolean> =
	| Transaction<pending>
	| OpStackDepositTransaction<pending>;

export type OpStackTransactionReceiptOverrides = {
	depositNonce?: bigint | undefined;
	depositReceiptVersion?: number | undefined;
	l1GasPrice: bigint | null;
	l1GasUsed: bigint | null;
	l1Fee: bigint | null;
	l1FeeScalar: number | null;
	// Mantle fee fields, returned on non-deposit receipts only. Values that
	// Mantle nodes read from 16- or 32-bit fields are numbers, wider ones bigints.
	/**
	 * L1 base fee scalar from Arsia on. Before Arsia, reth nodes return the
	 * legacy fee scalar here instead of `l1FeeScalar`: a 256-bit value with 6
	 * decimals (10000n is 0.01).
	 */
	l1BaseFeeScalar?: bigint | undefined;
	l1BlobBaseFee?: bigint | undefined;
	l1BlobBaseFeeScalar?: number | undefined;
	operatorFeeScalar?: number | undefined;
	operatorFeeConstant?: bigint | undefined;
	/** ETH-to-MNT price ratio that converts the L1 fee into MNT. */
	tokenRatio?: bigint | undefined;
	daFootprintGasScalar?: number | undefined;
};
export type OpStackTransactionReceipt = TransactionReceipt &
	OpStackTransactionReceiptOverrides;

export type OpStackTransactionSerializable = OneOf<
	TransactionSerializableDeposit | TransactionSerializable
>;

export type OpStackTransactionSerialized<
	type extends OpStackTransactionType = OpStackTransactionType,
> = type extends "deposit"
	? TransactionSerializedDeposit
	: TransactionSerialized<type>;

export type OpStackTransactionType = TransactionType | "deposit";

export type TransactionSerializableDeposit<
	quantity = bigint,
	index = number,
> = Omit<
	TransactionSerializableBase<quantity, index>,
	"nonce" | "r" | "s" | "v"
> & {
	from: Hex;
	isSystemTx?: boolean;
	mint?: bigint | undefined;
	sourceHash: Hex;
	type: "deposit";
	ethValue?: bigint | undefined;
	ethTxValue?: bigint | undefined;
};

export type TransactionSerializedDeposit = `0x7e${string}`;
