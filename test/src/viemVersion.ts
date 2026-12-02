/* c8 ignore start */
// Some expectations follow a viem release, such as the `blockTime` defaults from
// 2.31.0, and the unit tests also run against older viem versions in the peer
// range.

import { createRequire } from "node:module";

const toNumber = (version: string) => {
	const [major = 0, minor = 0, patch = 0] = version.split(".").map(Number);
	return (major * 1_000 + minor) * 1_000 + patch;
};

const installed = toNumber(
	(createRequire(import.meta.url)("viem/package.json") as { version: string })
		.version,
);

/** True when the installed viem is `version` or newer. */
export const viemAtLeast = (version: string) => installed >= toNumber(version);
/* c8 ignore stop */
