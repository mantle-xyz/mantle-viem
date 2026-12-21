// Checks the TypeScript examples in the docs against the packed package, the
// way a reader copies them (run after `pnpm build`). Pages: every `*.md` and
// `*.mdx` under site/docs/pages, plus README.md.
//
// Code groups (`:::code-group` … `:::`) hold complete examples in named
// blocks (```ts [example.ts]); a named block outside a code group is a group
// of its own. Each combination of a group's blocks gets its own directory with
// every block saved under the file name from its label, and all combinations
// are type-checked in one strict consumer program (`skipLibCheck: false`) set
// up like check-package.mjs. A combination takes one block per file name:
// tabs such as `config.ts (JSON-RPC Account)` and `config.ts (Local Account)`
// are alternatives for config.ts, and a block with an inline
// `// JSON-RPC Account` / `// Local Account` pair, each marker followed by one
// statement line, is split into one variant per marker. Blocks are checked as
// vocs's copy button copies them: without the lines marked `[!code --]`. The
// only ambient declaration is the browser's `window.ethereum`.
//
// Every other ts/js block is a fragment: a partial snippet that relies on the
// page's example for imports and names. Fragments are only parsed for syntax
// errors (with the repo's typescript package), and their package imports are
// type-checked in the same program.
//
// The checker itself rejects what it cannot check faithfully: unclosed fences
// and groups, an unlabelled script block inside a code group, a script file
// label on a block whose language is not ts/js, bad labels, inline markers in
// any other shape, the escape hatches `@ts-ignore`, `@ts-expect-error`,
// `@ts-nocheck`, any `any` type and `as unknown as` casts, and
// `declare global` / `declare module`, which would leak into the other
// examples of the shared program.
//
// Diagnostics are reported at their markdown line, merged across the
// combinations of a group that report the same one. As in check-package.mjs,
// a diagnostic is tolerated only if it is located in a dependency's
// declarations and reported identically by a viem-only control project;
// checker errors, compiler process failures and diagnostics without a location
// fail the check.
//
// Usage:
//   node ./scripts/check-docs.mjs [--package <tgz>] [--viem <viem package dir>] [--typescript <tsc.js>] [--file <path substring>]
// Defaults: packs the working tree; checks against ./node_modules/viem; checks
// every page (--file: only pages whose repo-relative path contains it). The
// type check runs the compiler API of the TypeScript installation that the
// given tsc belongs to.

import { spawnSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	realpathSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import ts from "typescript";
import {
	controlSource,
	createConsumer,
	evaluateControl,
	evaluateTypeCheck,
	packTarball,
} from "./check-package.mjs";

const scriptLanguages = new Set([
	"ts",
	"tsx",
	"mts",
	"cts",
	"typescript",
	"js",
	"jsx",
	"mjs",
	"cjs",
	"javascript",
]);
// A label naming a script file, optionally followed by a tab name.
const scriptLabel = /^[\w.-]+\.(?:[mc]?[jt]s|[jt]sx)(?: \(.+\))?$/;

/**
 * A fenced code block: `code[i]` is on markdown line `line + 1 + i`, `end` is
 * the line of the closing fence.
 * @typedef {{ lang: string, label: string | undefined, line: number, end: number, code: string[] }} Block
 * @typedef {{ line: number, blocks: Block[], standalone?: boolean }} Group
 * @typedef {{ line: number, message: string }} ParseError
 */

/**
 * The lines as vocs's copy button copies them: it leaves out the lines that
 * shiki marks with a `[!code --]` comment (`[!code --:N]`: N lines). They are
 * blanked, so every other line keeps its markdown line.
 * @param {string[]} lines
 */
function copiedLines(lines) {
	const copied = [...lines];
	for (const [i, line] of lines.entries()) {
		const removed = /\/[/*].*\[!code --(?::(\d+))?\]/.exec(line);
		if (removed) copied.fill("", i, i + Number(removed[1] ?? 1));
	}
	return copied;
}

/**
 * Collects a page's code groups with their named script blocks (a named block
 * outside a code group is a standalone group), and its fragments: the other
 * script blocks.
 * @param {string} text
 */
export function parseMarkdown(text) {
	const lines = text.split(/\r?\n/);
	/** @type {Group[]} */
	const groups = [];
	/** @type {Block[]} */
	const fragments = [];
	/** @type {ParseError[]} */
	const errors = [];
	/** @type {Group | undefined} */
	let group;
	for (let i = 0; i < lines.length; i++) {
		const fence = /^\s*(`{3,}|~{3,})(.*)$/.exec(lines[i]);
		const directive = lines[i].trim();
		if (fence) {
			const closing = new RegExp(
				`^\\s*${fence[1][0]}{${fence[1].length},}\\s*$`,
			);
			const end = lines.findIndex((line, j) => j > i && closing.test(line));
			if (end === -1) {
				errors.push({ line: i + 1, message: "code fence is not closed" });
				break;
			}
			const info = fence[2].trim();
			/** @type {Block} */
			const block = {
				// `TS` and `ts{2-3}` (line highlights) are ts too.
				lang: info
					.split(/\s/)[0]
					.toLowerCase()
					.replace(/\{.*\}$/, ""),
				label: /\[([^\]]*)\]/.exec(info)?.[1],
				line: i + 1,
				end: end + 1,
				code: copiedLines(lines.slice(i + 1, end)),
			};
			i = end;
			if (!scriptLanguages.has(block.lang)) {
				if (block.label && scriptLabel.test(block.label))
					errors.push({
						line: block.line,
						message: `\`${block.label}\` names a script file, but the block's language is not ts or js`,
					});
			} else if (group) {
				if (block.label) group.blocks.push(block);
				else
					errors.push({
						line: block.line,
						message: `unlabelled script block inside the code group starting at line ${group.line}`,
					});
			} else if (block.label)
				groups.push({ line: block.line, blocks: [block], standalone: true });
			else fragments.push(block);
		} else if (group && directive.startsWith(":::")) {
			if (directive === ":::") {
				groups.push(group);
				group = undefined;
			} else
				errors.push({
					line: i + 1,
					message: `\`${directive}\` inside the code group starting at line ${group.line}`,
				});
		} else if (directive === ":::code-group")
			group = { line: i + 1, blocks: [] };
	}
	if (group)
		errors.push({
			line: group.line,
			message: "code group is not closed by a `:::` line",
		});
	return { groups, fragments, errors };
}

// Only these exact lines are markers, so ordinary comments starting with the
// same words stay comments. A malformed pair is still compiled as one block,
// where its two `account` declarations clash.
const markers = ["// JSON-RPC Account", "// Local Account"];

/**
 * A block as it is compiled: its lines and the markdown line of each.
 * @typedef {{ label: string, file: string, lines: string[], lineMap: number[], end: number }} Variant
 */

/**
 * Splits a block holding the inline `// JSON-RPC Account` / `// Local Account`
 * pair into one variant per marker, keeping that marker and its statement line
 * and dropping the other two lines. Any other block is a single variant.
 * @param {Block} block
 * @param {string} file
 * @returns {Variant[] | ParseError}
 */
export function blockVariants(block, file) {
	const { code, line, end } = block;
	/** @param {string} suffix @param {number[]} drop */
	const variant = (suffix, drop) => {
		const kept = code.flatMap((_, i) => (drop.includes(i) ? [] : [i]));
		return {
			label: `${block.label}${suffix}`,
			file,
			lines: kept.map((i) => code[i]),
			lineMap: kept.map((i) => line + 1 + i),
			end,
		};
	};
	const found = code.flatMap((text, i) =>
		markers.includes(text.trim()) ? [i] : [],
	);
	if (found.length === 0) return [variant("", [])];
	const [j] = found;
	/** A non-blank line that is not a comment. @param {number} i */
	const statement = (i) => /^\s*[^\s/]/.test(code[i] ?? "");
	if (
		found.length !== 2 ||
		found[1] !== j + 2 ||
		code[j].trim() !== markers[0] ||
		code[j + 2].trim() !== markers[1] ||
		!statement(j + 1) ||
		!statement(j + 3)
	)
		return {
			line: line + 1 + j,
			message:
				"inline variants must be `// JSON-RPC Account`, one statement line, `// Local Account`, one statement line",
		};
	return [
		variant(" (// JSON-RPC Account)", [j + 2, j + 3]),
		variant(" (// Local Account)", [j, j + 1]),
	];
}

/**
 * Expands a code group's named blocks into combinations of one variant per
 * file name; tabs such as `config.ts (Local Account)` are variants of their
 * file. A combination's label names its variants of files that have several.
 * @param {Block[]} blocks
 */
export function groupCombinations(blocks) {
	/** @type {Map<string, Variant[]>} */
	const files = new Map();
	/** @type {ParseError[]} */
	const errors = [];
	const labels = new Set();
	for (const block of blocks) {
		const file = /^([\w.-]+\.tsx?)(?: \(.+\))?$/.exec(block.label ?? "")?.[1];
		const variants = file
			? blockVariants(block, file)
			: {
					line: block.line,
					message: `label \`${block.label}\` is not a .ts/.tsx file name, optionally followed by " (tab name)"`,
				};
		if (labels.has(block.label))
			errors.push({
				line: block.line,
				message: `duplicate label \`${block.label}\``,
			});
		else if (file && Array.isArray(variants))
			files.set(file, [...(files.get(file) ?? []), ...variants]);
		else errors.push(/** @type {ParseError} */ (variants));
		labels.add(block.label);
	}
	if (errors.length) return { combinations: [], errors };

	/** @type {Variant[][]} */
	let combinations = [[]];
	for (const variants of files.values())
		combinations = combinations.flatMap((c) => variants.map((v) => [...c, v]));
	return {
		combinations: combinations.map((variants) => ({
			label: variants
				.filter((v) => (files.get(v.file) ?? []).length > 1)
				.map((v) => v.label)
				.join(" + "),
			variants,
		})),
		errors,
	};
}

/**
 * Generated files must be ES modules, or all combinations would share one
 * global scope. A block without import/export gets `export {}` on an extra
 * last line, which keeps the line mapping intact.
 * @param {string[]} lines
 * @param {string} file
 */
export function moduleSource(lines, file) {
	const text = lines.join("\n");
	const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022);
	return ts.isExternalModule(source) ? text : `${text}\nexport {}`;
}

/** A file name to parse the block with. @param {Block} block */
const scriptName = (block) =>
	`block.${{ tsx: "tsx", jsx: "jsx", js: "js", javascript: "js", mjs: "js", cjs: "js" }[block.lang] ?? "ts"}`;

/**
 * Syntax errors of a fragment, at their markdown line.
 * @param {Block} block
 */
export function syntaxErrors(block) {
	const { diagnostics = [] } = ts.transpileModule(block.code.join("\n"), {
		fileName: scriptName(block),
		reportDiagnostics: true,
		compilerOptions: {
			module: ts.ModuleKind.ESNext,
			target: ts.ScriptTarget.ES2022,
		},
	});
	return diagnostics.map((d) => ({
		line:
			d.file && d.start !== undefined
				? block.line + 1 + d.file.getLineAndCharacterOfPosition(d.start).line
				: block.line,
		text: `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`,
	}));
}

/**
 * Escape hatches that would let a broken example pass, and declarations that
 * would leak into the other examples of the shared program, at their markdown
 * line. Types, casts and declarations come from the syntax tree, so the same
 * words in a comment or string are fine.
 * @param {Block} block
 */
export function disallowedConstructs(block) {
	const text = block.code.join("\n");
	const source = ts.createSourceFile(
		scriptName(block),
		text,
		ts.ScriptTarget.ES2022,
	);
	/** @type {[number, string][]} */
	const found = [
		...text.matchAll(/@ts-(?:ignore|expect-error|nocheck)\b/g),
	].map((m) => [m.index ?? 0, m[0]]);
	/** @param {ts.Node} node */
	const isAssertion = (node) =>
		ts.isAsExpression(node) || ts.isTypeAssertionExpression(node);
	/** @param {ts.Node} node */
	const visit = (node) => {
		// Any `any`: `: any`, `as any`, `<any>x`, `Array<any>` …
		if (node.kind === ts.SyntaxKind.AnyKeyword)
			found.push([node.getStart(source), "any"]);
		// A double cast such as `x as unknown as T`.
		if (isAssertion(node)) {
			let inner = node.expression;
			while (ts.isParenthesizedExpression(inner)) inner = inner.expression;
			if (
				isAssertion(inner) &&
				inner.type.kind === ts.SyntaxKind.UnknownKeyword
			)
				found.push([inner.type.getStart(source), "as unknown as"]);
		}
		if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name))
			found.push([node.getStart(source), "declare module"]);
		if (
			ts.isModuleDeclaration(node) &&
			ts.isIdentifier(node.name) &&
			node.name.text === "global"
		)
			found.push([node.getStart(source), "declare global"]);
		ts.forEachChild(node, visit);
	};
	visit(source);
	return found
		.sort((a, b) => a[0] - b[0])
		.map(([position, construct]) => ({
			line:
				block.line + 1 + source.getLineAndCharacterOfPosition(position).line,
			message: `\`${construct}\` is not allowed in doc examples`,
		}));
}

/**
 * The fragment's package (non-relative) import declarations at their original
 * positions with everything else blanked out, or undefined if it has none.
 * @param {Block} block
 */
export function packageImports(block) {
	const text = block.code.join("\n");
	const source = ts.createSourceFile(
		scriptName(block),
		text,
		ts.ScriptTarget.ES2022,
	);
	const imports = source.statements.filter(
		(s) =>
			ts.isImportDeclaration(s) &&
			ts.isStringLiteral(s.moduleSpecifier) &&
			!/^[./]/.test(s.moduleSpecifier.text),
	);
	if (imports.length === 0) return undefined;
	let out = text.replace(/[^\n]/g, " ");
	for (const s of imports) {
		const start = s.getStart(source);
		out = out.slice(0, start) + text.slice(start, s.end) + out.slice(s.end);
	}
	return out;
}

/**
 * Where the lines of a generated file come from: `lineMap[i]` is the markdown
 * line of line i + 1, and `end` (the closing fence) takes any line past them.
 * @typedef {{ page: string, context: string, label: string, lineMap: number[], end: number, combination?: string, fragment?: string }} Source
 */

/**
 * Maps compiler diagnostics to the doc blocks they come from.
 * @param {string[]} diagnostics first lines, as evaluateTypeCheck returns them
 * @param {string} output the compiler output, for the indented lines that
 *   elaborate a diagnostic
 * @param {Map<string, Source>} sources generated file -> its source
 */
export function mapDiagnostics(diagnostics, output, sources) {
	/** @type {Map<string, string[]>} */
	const details = new Map();
	let last = "";
	for (const line of output.split("\n")) {
		if (/^\s/.test(line)) details.get(last)?.push(line.trimEnd());
		else details.set((last = line.trimEnd()), []);
	}
	/** @type {{ source: Source, line: number, text: string, details: string[] }[]} */
	const mapped = [];
	/** Diagnostics outside the doc blocks, with their elaboration. */
	const unmapped = [];
	for (const diagnostic of diagnostics) {
		const [, file, row, code, message] =
			/^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/.exec(diagnostic) ?? [];
		const source = sources.get(file);
		const lines = details.get(diagnostic) ?? [];
		if (source)
			mapped.push({
				source,
				line: source.lineMap[Number(row) - 1] ?? source.end,
				text: `${code}: ${message}`,
				details: lines,
			});
		else unmapped.push([diagnostic, ...lines].join("\n"));
	}
	return { mapped, unmapped };
}

/** @param {string} dir @returns {string[]} */
function markdownFiles(dir) {
	// Manual walk: `readdirSync({ recursive })` needs Node >= 18.17 (.nvmrc is 18.12).
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return markdownFiles(path);
		return /\.mdx?$/.test(entry.name) ? [path] : [];
	});
}

const compilerOptions = {
	module: "esnext",
	moduleResolution: "bundler",
	target: "es2022",
	lib: ["es2022", "dom"],
	strict: true,
	noEmit: true,
	skipLibCheck: false,
	types: [],
};

// The examples run in a browser with an injected EIP-1193 provider.
const ambient = `import type { EIP1193Provider } from "viem";
declare global {
	interface Window {
		ethereum: EIP1193Provider;
	}
}
`;

// `tsc` reports no type errors at all once any file has a syntax error, so one
// broken example would hide the problems of every other. The compiler API
// reports both, printed here in the `tsc --pretty false` format.
// Arguments: the typescript module, the tsconfig file.
const typeCheckSource = `const ts = require(process.argv[1]);
const config = ts.getParsedCommandLineOfConfigFile(process.argv[2], undefined, {
	...ts.sys,
	onUnRecoverableConfigFileDiagnostic: (d) => {
		throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\\n"));
	},
});
const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram({
	rootNames: config.fileNames,
	options: config.options,
	configFileParsingDiagnostics: config.errors,
}));
process.stdout.write(ts.formatDiagnostics(diagnostics, {
	getCanonicalFileName: (file) => file,
	getCurrentDirectory: () => ts.sys.getCurrentDirectory(),
	getNewLine: () => "\\n",
}));
process.exitCode = diagnostics.length ? 2 : 0;
`;

/**
 * @param {string} cwd
 * @param {string} typescript
 * @param {string} config
 */
const typeCheck = (cwd, typescript, config) =>
	spawnSync("node", ["-e", typeCheckSource, typescript, config], {
		cwd,
		encoding: "utf8",
		// Every broken example prints its own errors, some with long type
		// elaborations: allow more than the 1 MiB default.
		maxBuffer: 64 * 1024 * 1024,
	});

function main() {
	const root = fileURLToPath(new URL("..", import.meta.url));
	const { values } = parseArgs({
		options: {
			package: { type: "string" },
			viem: { type: "string" },
			typescript: { type: "string" },
			file: { type: "string" },
		},
	});
	const tsc = resolve(
		values.typescript ?? join(root, "node_modules/typescript/bin/tsc"),
	);
	// The compiler API next to the given tsc (bin/tsc or lib/tsc.js).
	const typescript = resolve(dirname(tsc), "../lib/typescript.js");
	const viemDir = realpathSync(
		resolve(values.viem ?? join(root, "node_modules/viem")),
	);
	const pages = [
		join(root, "README.md"),
		...markdownFiles(join(root, "site/docs/pages")).sort(),
	]
		.map((path) => relative(root, path))
		.filter((page) => page.includes(values.file ?? ""));
	if (pages.length === 0) {
		console.error(`no doc page path contains "${values.file}"`);
		process.exitCode = 1;
		return;
	}

	const work = mkdtempSync(join(tmpdir(), "mantle-viem-docs-"));
	const consumer = join(work, "consumer");
	const tarball = packTarball(root, work, values.package);
	createConsumer(consumer, tarball, viemDir);
	/** @param {string} file @param {string} text */
	const write = (file, text) => {
		mkdirSync(dirname(join(consumer, file)), { recursive: true });
		writeFileSync(join(consumer, file), text);
	};

	// Results, merged when several combinations of a group report the same
	// diagnostic at the same markdown line.
	/** @type {Map<string, { page: string, line: number, context: string, labels: string[], text: string, details: string[] }>} */
	const items = new Map();
	const count = {
		groups: 0,
		standalone: 0,
		named: 0,
		combinations: 0,
		fragments: 0,
		checkerErrors: 0,
		fragmentProblems: 0,
	};
	/** @type {Set<string>} */
	const failingCombinations = new Set();
	/** @type {Set<string>} */
	const failingFragments = new Set();
	/**
	 * @param {string} page @param {number} line @param {string} context
	 * @param {string} text @param {string} [label] @param {string[]} [details]
	 * @returns {boolean} whether the item is new
	 */
	const report = (page, line, context, text, label = "", details = []) => {
		const key = [page, line, context, text].join("\0");
		const isNew = !items.has(key);
		const item = items.get(key) ?? {
			page,
			line,
			context,
			labels: [],
			text,
			details,
		};
		items.set(key, item);
		if (label && !item.labels.includes(label)) item.labels.push(label);
		return isNew;
	};

	// Generated file -> where its lines come from.
	/** @type {Map<string, Source>} */
	const sources = new Map();
	for (const page of pages) {
		const { groups, fragments, errors } = parseMarkdown(
			readFileSync(join(root, page), "utf8"),
		);
		/** @param {Block} block */
		const checkConstructs = (block) => {
			for (const { line, message } of disallowedConstructs(block))
				if (report(page, line, "not allowed", message)) count.checkerErrors++;
		};
		for (const group of groups) {
			count[group.standalone ? "standalone" : "groups"]++;
			if (group.blocks.length === 0) continue;
			count.named += group.blocks.length;
			group.blocks.forEach(checkConstructs);
			const { combinations, errors: groupErrors } = groupCombinations(
				group.blocks,
			);
			errors.push(...groupErrors);
			count.combinations += combinations.length;
			for (const [k, { label, variants }] of combinations.entries()) {
				const dir = `${page}/L${group.line}-${k + 1}`;
				for (const v of variants) {
					write(`${dir}/${v.file}`, moduleSource(v.lines, v.file));
					sources.set(`${dir}/${v.file}`, {
						page,
						context: group.standalone
							? `block at line ${group.line}`
							: `group starting at line ${group.line}`,
						label,
						lineMap: v.lineMap,
						end: v.end,
						combination: dir,
					});
				}
			}
		}
		for (const error of errors)
			if (report(page, error.line, "parse error", error.message))
				count.checkerErrors++;
		for (const block of fragments) {
			count.fragments++;
			checkConstructs(block);
			const context = `fragment at line ${block.line}`;
			for (const { line, text } of syntaxErrors(block)) {
				failingFragments.add(`${page}:${block.line}`);
				if (report(page, line, context, text)) count.fragmentProblems++;
			}
			const imports = packageImports(block);
			if (imports === undefined) continue;
			const file = `${page}/L${block.line}-imports.ts`;
			write(file, imports);
			sources.set(file, {
				page,
				context: `imports of the ${context}`,
				label: "",
				lineMap: block.code.map((_, i) => block.line + 1 + i),
				end: block.end,
				fragment: `${page}:${block.line}`,
			});
		}
	}

	write("docs-ambient.d.ts", ambient);
	write("control.ts", controlSource(false));
	write(
		"tsconfig.control.json",
		JSON.stringify({ compilerOptions, files: ["control.ts"] }),
	);
	write(
		"tsconfig.docs.json",
		JSON.stringify({
			compilerOptions,
			files: ["docs-ambient.d.ts", ...sources.keys()],
		}),
	);
	const control = evaluateControl(
		typeCheck(consumer, typescript, "tsconfig.control.json"),
	);
	const run = typeCheck(consumer, typescript, "tsconfig.docs.json");
	const result = evaluateTypeCheck(run, control);
	const { mapped, unmapped } = mapDiagnostics(
		result.packageErrors,
		run.stdout ?? "",
		sources,
	);
	/** Compiler problems and diagnostics that do not map to a doc block. */
	const other = [...result.problems, ...unmapped];
	for (const { source, line, text, details } of mapped) {
		if (source.combination) failingCombinations.add(source.combination);
		if (source.fragment) failingFragments.add(source.fragment);
		const isNew = report(
			source.page,
			line,
			source.context,
			text,
			source.label,
			details,
		);
		if (isNew && source.fragment) count.fragmentProblems++;
	}

	const entries = [...items.values()].sort(
		(a, b) => pages.indexOf(a.page) - pages.indexOf(b.page) || a.line - b.line,
	);
	const { version } = JSON.parse(
		readFileSync(join(viemDir, "package.json"), "utf8"),
	);
	console.log(`# docs against viem ${version} (${tarball})`);
	console.log(
		`pages: ${pages.length}, code groups: ${count.groups}, standalone named blocks: ${count.standalone}, named blocks: ${count.named}, combinations: ${count.combinations}, fragments: ${count.fragments}`,
	);
	console.log(
		`failing combinations: ${failingCombinations.size}/${count.combinations}, fragment problems: ${count.fragmentProblems} (in ${failingFragments.size}/${count.fragments} fragments), checker errors: ${count.checkerErrors}, problems outside doc blocks: ${other.length}, known viem errors: ${result.upstreamErrors.length}`,
	);
	console.log(`total diagnostics: ${entries.length + other.length}`);
	let page = "";
	for (const entry of entries) {
		if (entry.page !== page) {
			page = entry.page;
			const n = entries.filter((e) => e.page === page).length;
			console.log(`\n## ${page} (${n})`);
		}
		const context = [entry.context, entry.labels.join(" | ")]
			.filter(Boolean)
			.join(", ");
		console.log(`${entry.page}:${entry.line} [${context}] ${entry.text}`);
		for (const detail of entry.details) console.log(detail);
	}
	if (other.length)
		console.log(
			`\n## problems outside doc blocks (${other.length})\n${other.join("\n")}`,
		);
	console.log(`\nconsumer kept in ${consumer}`);
	if (entries.length + other.length > 0) process.exitCode = 1;
}

// import.meta.url is the real path: compare it with the real path of the
// script, or running through a symlinked directory would silently do nothing.
if (
	process.argv[1] &&
	realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
)
	main();
