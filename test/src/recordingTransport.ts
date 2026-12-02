/* c8 ignore start */
// Offline transport used by `*.unit.test.ts`: records every request and answers
// from a fixed method -> result map. Any other method throws, so a test fails
// when an action starts sending an RPC it did not send before.

import { custom } from "viem";

export type RecordedRequest = { method: string; params: unknown };

export function createRecordingTransport(responses: Record<string, unknown>) {
	const requests: RecordedRequest[] = [];
	const transport = custom(
		{
			async request({ method, params }: { method: string; params?: unknown }) {
				requests.push({ method, params });
				if (!(method in responses)) {
					throw new Error(`recording transport: unexpected ${method}`);
				}
				return responses[method];
			},
		},
		{ retryCount: 0 },
	);
	return { transport, requests };
}
/* c8 ignore stop */
