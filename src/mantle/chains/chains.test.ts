import type { Address, Chain } from "viem";
import { getCode, reset } from "viem/actions";
import { mainnet, sepolia } from "viem/chains";
import { describe, expect, test } from "vitest";
import { anvilMainnet, anvilSepolia } from "~test/src/anvil.js";
import { mantle, mantleHoodiTestnet, mantleSepoliaTestnet } from "./index.js";

// chains.unit.test.ts pins these addresses as constants; this file checks that
// the addresses point at deployed code on the settlement chain they are keyed
// by. An address that is merely well-formed passes there and fails here.

type Target = {
	name: string;
	chain: Chain;
	client: ReturnType<typeof anvilMainnet.getClient>;
	forkUrl: string;
	forkBlockNumber: bigint;
	sourceId: number;
};

const targets: Target[] = [
	{
		name: "Mantle",
		chain: mantle,
		client: anvilMainnet.getClient(),
		forkUrl: anvilMainnet.forkUrl,
		forkBlockNumber: 19868020n,
		sourceId: mainnet.id,
	},
	{
		name: "Mantle Sepolia",
		chain: mantleSepoliaTestnet,
		client: anvilSepolia.getClient(),
		forkUrl: anvilSepolia.forkUrl,
		forkBlockNumber: 6632531n,
		sourceId: sepolia.id,
	},
];

const l1Contracts = [
	"l2OutputOracle",
	"l1CrossDomainMessenger",
	"portal",
	"l1StandardBridge",
] as const;

function addressOf(target: Target, name: (typeof l1Contracts)[number]) {
	const entry = (
		target.chain.contracts as Record<
			string,
			Record<number, { address: Address; blockCreated?: number }>
		>
	)[name]?.[target.sourceId];
	expect(
		entry,
		`${target.name}: no ${name} for chain ${target.sourceId}`,
	).toBeDefined();
	return entry as { address: Address; blockCreated?: number };
}

describe.each(targets)("$name", (target) => {
	const forked = reset(target.client, {
		blockNumber: target.forkBlockNumber,
		jsonRpcUrl: target.forkUrl,
	});

	test.each(l1Contracts)("%s is deployed on L1", async (name) => {
		await forked;
		const { address } = addressOf(target, name);
		const code = await getCode(target.client, { address });
		expect(code, `${target.name}.${name} at ${address}`).toBeTruthy();
		expect(code).not.toBe("0x");
	});

	test("multicall3 is deployed on L1", async () => {
		await forked;
		const multicall3 = target.chain.contracts?.multicall3;
		expect(multicall3?.address).toBe(
			"0xcA11bde05977b3631167028862bE2a173976CA11",
		);
		const code = await getCode(target.client, {
			address: multicall3!.address,
		});
		expect(code).not.toBe("0x");
	});

	// `blockCreated` is the block the contract was deployed in, so the block
	// before it must hold no code. Without this, any block number low enough
	// would pass the check above.
	test.each(["portal", "l1StandardBridge"] as const)(
		"%s has no code one block before blockCreated",
		async (name) => {
			await forked;
			const { address, blockCreated } = addressOf(target, name);
			expect(blockCreated).toBeDefined();
			const at = (blockNumber: bigint) =>
				getCode(target.client, { address, blockNumber });

			expect(await at(BigInt(blockCreated!))).not.toBe("0x");
			expect(await at(BigInt(blockCreated!) - 1n)).toBeUndefined();
		},
	);
});

// Hoodi (560048) has no anvil instance in this suite, so its four L1 addresses
// and the blockCreated of its portal and bridge are checked nowhere here.
// mantle-function-test covers them against a live Hoodi L1 endpoint.
test.skip(`Mantle Hoodi: L1 ${mantleHoodiTestnet.sourceId} is not forked here`, () => {});
