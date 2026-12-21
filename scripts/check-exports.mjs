// Checks that every public export in src/mantle is reachable from a package
// entry point (run after `pnpm build`).
//
// The package has four entries (".", "./actions", "./chains", "./utils"). A name
// declared with `export` in an implementation file but absent from all four is
// unreachable: consumers cannot import it, and for a type they cannot annotate
// their own wrappers either. That is how the v0.2.0 gap in the bridge actions
// went unnoticed, so this guards the same ground.
//
// Internals are expected to stay unreachable, so the check compares against the
// allow list below and fails only on names that leave or join it. Moving a name
// out of the list is the normal way to export something new.
//
// Usage:
//   node ./scripts/check-exports.mjs [--json]

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = join(root, "src/mantle");

const entryPoints = {
	".": "dist/types/index.d.ts",
	"./actions": "dist/types/actions/index.d.ts",
	"./chains": "dist/types/chains/index.d.ts",
	"./utils": "dist/types/utils/index.d.ts",
};

// Names that are deliberately internal. Each one is either an implementation
// detail with no use outside this package, or has an identical counterpart in
// viem that upstream does not export either.
const internal = new Set([
	// ABIs and contract tables, superseded by the chain definitions.
	"contracts",
	"formatters",
	"l1StandardBridge",
	"l2OutputOracleAbi",
	"l2StandardBridge",
	"l2ToL1MessagePasserAbi",
	"portal2Abi",
	"portalAbi",
	// Request builders used by the deposit and withdrawal actions.
	"DepositArgs",
	"DepositFunctionName",
	"DepositRequest",
	"InitWithdrawFunctionName",
	"InitialteWithdrawalRequest",
	"WithdrawArgs",
	"depositABI",
	"depositErc20Function",
	"l1StandardBridgeName",
	"parseDepositRequest",
	"parseInitWithdrawRequest",
	"parseWithdrawL2Token",
	// Serialization and parsing helpers.
	"assertTransactionDeposit",
	"toTransactionArray",
	"SerializeTransactionDepositReturnType",
	// Promise and polling helpers, identical to viem's own unexported ones.
	"getCache",
	"poll",
	"promiseCache",
	"responseCache",
	"wait",
	"withCache",
	"GetCacheErrorType",
	"PollErrorType",
	// Proof node helper for buildProveWithdrawal.
	"maybeAddProofNode",
	// Deprecated alias, kept on the client only.
	"estimateInitiateERC20Withdrawal",
	// Error reserved for the Portal v3 dispute game path, not thrown yet.
	"GameNotFoundError",
	"GameNotFoundErrorType",
	// Types with an identical shape in viem that upstream does not export.
	"ErrorType",
	"GetAccountParameter",
	"GetContractAddressParameter",
	"OpStackTransactionSerializable",
	"OpStackTransactionSerialized",
	"OpStackTransactionType",
	"TargetChain",
	"TransactionSerializableDeposit",
	"TransactionSerializedDeposit",
]);

/**
 * Lists the implementation files whose exports make up the public surface.
 * @param {string} dir
 * @returns {string[]}
 */
function implementationFiles(dir) {
	const out = [];
	for (const entry of readdirSync(dir)) {
		const path = join(dir, entry);
		if (statSync(path).isDirectory()) {
			out.push(...implementationFiles(path));
			continue;
		}
		if (!entry.endsWith(".ts")) continue;
		if (entry.includes(".test.") || entry.includes(".bench.")) continue;
		if (entry === "index.ts") continue;
		out.push(path);
	}
	return out;
}

/**
 * Collects the top-level exported names of one implementation file.
 * @param {string} path
 * @returns {Map<string, "value" | "type">}
 */
export function declaredExports(path) {
	const source = ts.createSourceFile(
		path,
		readFileSync(path, "utf8"),
		ts.ScriptTarget.Latest,
		true,
	);
	const found = new Map();
	for (const statement of source.statements) {
		const exported = ts
			.getModifiers(statement)
			?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
		if (!exported) continue;
		if (ts.isVariableStatement(statement)) {
			for (const declaration of statement.declarationList.declarations) {
				if (ts.isIdentifier(declaration.name))
					found.set(declaration.name.text, "value");
			}
			continue;
		}
		if (!("name" in statement) || !statement.name) continue;
		if (!ts.isIdentifier(statement.name)) continue;
		const isType =
			ts.isTypeAliasDeclaration(statement) ||
			ts.isInterfaceDeclaration(statement);
		found.set(statement.name.text, isType ? "type" : "value");
	}
	return found;
}

/**
 * Collects the names each entry point exports, from the built declarations.
 * @returns {Map<string, Set<string>>}
 */
export function entryExports() {
	const files = Object.values(entryPoints).map((path) => join(root, path));
	const program = ts.createProgram(files, {
		target: ts.ScriptTarget.Latest,
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		skipLibCheck: true,
		noEmit: true,
	});
	const checker = program.getTypeChecker();
	const byEntry = new Map();
	for (const [entry, path] of Object.entries(entryPoints)) {
		const file = program.getSourceFile(join(root, path));
		if (!file) throw new Error(`missing declaration file for "${entry}"`);
		const symbol = checker.getSymbolAtLocation(file);
		if (!symbol) throw new Error(`no module symbol for "${entry}"`);
		byEntry.set(
			entry,
			new Set(checker.getExportsOfModule(symbol).map((it) => it.getName())),
		);
	}
	return byEntry;
}

const { values: options } = parseArgs({
	options: { json: { type: "boolean", default: false } },
});

const byEntry = entryExports();
const reachable = new Set([...byEntry.values()].flatMap((set) => [...set]));

const declared = new Map();
for (const path of implementationFiles(sourceRoot)) {
	for (const [name, kind] of declaredExports(path)) {
		if (!declared.has(name))
			declared.set(name, { kind, file: relative(root, path) });
	}
}

const unreachable = [...declared]
	.filter(([name]) => !reachable.has(name))
	.map(([name, meta]) => ({ name, ...meta }));

const newlyUnreachable = unreachable.filter((it) => !internal.has(it.name));
const nowReachable = [...internal].filter((name) => reachable.has(name));

if (options.json) {
	console.log(
		JSON.stringify(
			{
				byEntry: Object.fromEntries([...byEntry].map(([k, v]) => [k, v.size])),
				unreachable,
				newlyUnreachable,
				nowReachable,
			},
			null,
			2,
		),
	);
} else {
	const counts = [...byEntry]
		.map(([entry, names]) => `${entry} ${names.size}`)
		.join(", ");
	console.log(`entry exports: ${counts}`);
	console.log(
		`declared in src/mantle: ${declared.size}, unreachable: ${unreachable.length} (${internal.size} expected)`,
	);
	for (const it of newlyUnreachable)
		console.log(
			`  unreachable and not on the allow list: ${it.name} (${it.kind}, ${it.file})`,
		);
	for (const name of nowReachable)
		console.log(`  now reachable, drop from the allow list: ${name}`);
}

if (newlyUnreachable.length > 0 || nowReachable.length > 0) process.exit(1);
