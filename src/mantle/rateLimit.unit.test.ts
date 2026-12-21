import { createServer } from "node:http";
import { createClient, http } from "viem";
import { getBlockNumber, watchBlockNumber } from "viem/actions";
import { mainnet } from "viem/chains";
import { afterEach, beforeEach, expect, test } from "vitest";
import { publicActionsL1 } from "./decorators/publicL1.js";
import { mantle } from "./chains/index.js";

// A rate limited endpoint is not a performance question: the answers below hold
// at any speed. What it must not do is return a stale or default answer while
// looking healthy, because the caller then acts on a wrong chain state.

type Mode = "ok" | "deny";

let mode: Mode = "ok";
let denials = 0;
let height = 0x100n;
let url = "";
let server: ReturnType<typeof createServer>;

beforeEach(async () => {
	mode = "ok";
	denials = 0;
	height = 0x100n;
	server = createServer((request, response) => {
		let body = "";
		request.on("data", (chunk) => {
			body += chunk;
		});
		request.on("end", () => {
			const { id, method } = JSON.parse(body);
			if (mode === "deny" || denials > 0) {
				if (denials > 0) denials -= 1;
				response.writeHead(429, { "content-type": "text/plain" });
				response.end("Too Many Requests");
				return;
			}
			const result = (() => {
				switch (method) {
					case "eth_chainId":
						return `0x${mainnet.id.toString(16)}`;
					case "eth_blockNumber":
						height += 1n;
						return `0x${height.toString(16)}`;
					default:
						return `0x${"0".repeat(64)}`;
				}
			})();
			response.writeHead(200, { "content-type": "application/json" });
			response.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
		});
	});
	await new Promise<void>((resolve) => server.listen(0, resolve));
	const address = server.address();
	if (!address || typeof address === "string") throw new Error("no port");
	url = `http://127.0.0.1:${address.port}`;
});

afterEach(() => {
	server.close();
});

function clientFor() {
	return createClient({ chain: mainnet, transport: http(url) }).extend(
		publicActionsL1(),
	);
}

/** Awaits a call that must reject, and hands back the rejection as an Error. */
async function rejectionOf(promise: Promise<unknown>): Promise<Error> {
	try {
		await promise;
	} catch (error) {
		expect(error).toBeInstanceOf(Error);
		return error as Error;
	}
	throw new Error("expected the call to reject");
}

test("a burst of 429s is retried and then answered", async () => {
	denials = 2;
	const client = clientFor();
	expect(await getBlockNumber(client, { cacheTime: 0 })).toBeGreaterThan(0n);
});

test("sustained 429s reject, and the error names the status", async () => {
	mode = "deny";
	const client = clientFor();
	const error = await rejectionOf(getBlockNumber(client, { cacheTime: 0 }));
	// Anything but a recognisable transport failure would leave the caller
	// unable to tell a rate limit from an answer.
	expect(`${error.name} ${error.message}`).toMatch(/429|Too Many Requests/);
});

test("a mantle action surfaces the 429 instead of taking a fallback", async () => {
	mode = "deny";
	const client = clientFor();
	const error = await rejectionOf(
		client.getPortalVersion({ targetChain: mantle }),
	);
	// `getWithdrawalStatus` defaults a reverting portal read; a transport error
	// must not take the same path, or a proven withdrawal reads as unproven.
	expect(`${error.name} ${error.message}`).toMatch(
		/429|Too Many Requests|HttpRequestError/,
	);
});

test("watchBlockNumber reports the rate limit rather than going quiet", async () => {
	const client = clientFor();
	const blocks: number[] = [];
	const errors: string[] = [];
	const unwatch = watchBlockNumber(client, {
		onBlockNumber: (blockNumber) => blocks.push(Number(blockNumber)),
		onError: (error) => errors.push(error.name),
		emitOnBegin: true,
		pollingInterval: 200,
	});
	await new Promise((resolve) => setTimeout(resolve, 900));
	mode = "deny";
	// The transport retries with a backoff, so one poll takes about a second to
	// give up. Wait for several of them.
	await new Promise((resolve) => setTimeout(resolve, 6_000));
	unwatch();

	const skipped = blocks
		.slice(1)
		.filter((blockNumber, index) => blockNumber > blocks[index] + 1);
	expect(skipped).toEqual([]);
	// Neither delivering stale numbers nor falling silent: the caller is told.
	expect(errors.length).toBeGreaterThan(0);
}, 20_000);
