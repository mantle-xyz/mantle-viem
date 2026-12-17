import { describe, expect, test } from "vitest";
import {
	blockVariants,
	disallowedConstructs,
	groupCombinations,
	mapDiagnostics,
	moduleSource,
	packageImports,
	parseMarkdown,
	syntaxErrors,
} from "./check-docs.mjs";

const page = [
	"# Page", // 1
	":::code-group", // 2
	"```ts [example.ts]", // 3
	"import { account } from './config'", // 4
	"```", // 5
	"```TS{2} [config.ts (JSON-RPC Account)]", // 6
	"export const account = '0x1'", // 7
	"```", // 8
	"```ts [config.ts (Local Account)]", // 9
	"export const account = '0x2'", // 10
	"```", // 11
	"```ts", // 12
	"const inGroup = 1", // 13
	"```", // 14
	":::", // 15
	":::code-group", // 16
	"```bash [pnpm]", // 17
	"pnpm i @mantleio/viem", // 18
	"```", // 19
	":::", // 20
	"```ts", // 21
	":::", // 22
	"```", // 23
	"```ts [example.ts]", // 24
	"const standalone = 1", // 25
	"```", // 26
	"```text [other.ts]", // 27
	"x", // 28
	"```", // 29
].join("\n");

const block = (label: string | undefined, code: string[], line = 10) => ({
	lang: "ts",
	label,
	line,
	end: line + code.length + 1,
	code,
});

describe("parseMarkdown", () => {
	test("collects code groups, named blocks outside them as standalone groups, and fragments", () => {
		const { groups, fragments } = parseMarkdown(page);
		expect(
			groups.map((g) => [
				g.line,
				g.blocks.map((b) => [b.lang, b.label, b.line, b.end]),
				g.standalone,
			]),
		).toEqual([
			[
				2,
				[
					["ts", "example.ts", 3, 5],
					["ts", "config.ts (JSON-RPC Account)", 6, 8],
					["ts", "config.ts (Local Account)", 9, 11],
				],
				undefined,
			],
			[16, [], undefined],
			[24, [["ts", "example.ts", 24, 26]], true],
		]);
		expect(fragments.map((f) => [f.line, f.code])).toEqual([[21, [":::"]]]);
	});

	test("reports script blocks it cannot classify", () => {
		expect(parseMarkdown(page).errors).toEqual([
			{
				line: 12,
				message:
					"unlabelled script block inside the code group starting at line 2",
			},
			{
				line: 27,
				message:
					"`other.ts` names a script file, but the block's language is not ts or js",
			},
		]);
	});

	test("leaves out the lines that vocs's copy button drops", () => {
		const [fragment] = parseMarkdown(
			[
				"```ts",
				"a()",
				"b() // [!code --]",
				"c() /* [!code --:2] */",
				"d()",
				"e('[!code --]')",
				"f() // [!code ++]",
				"```",
			].join("\n"),
		).fragments;
		expect(fragment.code).toEqual([
			"a()",
			"",
			"",
			"",
			"e('[!code --]')",
			"f() // [!code ++]",
		]);
	});

	test("reports unclosed code groups and fences, and directives inside a code group", () => {
		expect(parseMarkdown(":::code-group\n```ts [a.ts]\n```").errors).toEqual([
			{ line: 1, message: "code group is not closed by a `:::` line" },
		]);
		expect(parseMarkdown("text\n```ts\nconst a = 1").errors).toEqual([
			{ line: 2, message: "code fence is not closed" },
		]);
		expect(parseMarkdown(":::code-group\n:::tip\n:::").errors).toEqual([
			{
				line: 2,
				message: "`:::tip` inside the code group starting at line 1",
			},
		]);
	});
});

describe("groupCombinations", () => {
	test("makes one combination per tab of a file", () => {
		const { combinations, errors } = groupCombinations(
			parseMarkdown(page).groups[0].blocks,
		);
		expect(errors).toEqual([]);
		expect(
			combinations.map((c) => [
				c.label,
				c.variants.map((v) => `${v.file}:${v.lineMap}`),
			]),
		).toEqual([
			["config.ts (JSON-RPC Account)", ["example.ts:4", "config.ts:7"]],
			["config.ts (Local Account)", ["example.ts:4", "config.ts:10"]],
		]);
	});

	test("makes a single, unlabeled combination without variants", () => {
		const { combinations } = groupCombinations([
			block("example.ts", ["a()"], 1),
			block("config.ts", ["b()"], 4),
		]);
		expect(combinations.map((c) => [c.label, c.variants.length])).toEqual([
			["", 2],
		]);
	});

	test("compiles a standalone named block as a one-block group", () => {
		const { combinations } = groupCombinations(
			parseMarkdown(page).groups[2].blocks,
		);
		expect(
			combinations.map((c) => [c.label, c.variants.map((v) => v.file)]),
		).toEqual([["", ["example.ts"]]]);
	});

	test("splits a config with inline account variants", () => {
		const { combinations } = groupCombinations([
			block("example.ts", ["a()"], 1),
			block(
				"config.ts",
				["// JSON-RPC Account", "b()", "// Local Account", "c()"],
				4,
			),
		]);
		expect(combinations.map((c) => c.label)).toEqual([
			"config.ts (// JSON-RPC Account)",
			"config.ts (// Local Account)",
		]);
	});

	test("reports duplicate labels and labels that are not TypeScript file names", () => {
		expect(
			groupCombinations([
				block("example.ts", ["a()"], 1),
				block("example.ts", ["b()"], 4),
				block("Example", ["c()"], 7),
			]),
		).toEqual({
			combinations: [],
			errors: [
				{ line: 4, message: "duplicate label `example.ts`" },
				{
					line: 7,
					message:
						'label `Example` is not a .ts/.tsx file name, optionally followed by " (tab name)"',
				},
			],
		});
	});
});

describe("blockVariants", () => {
	test("keeps one marker with its statement line per variant, mapping the remaining lines", () => {
		const code = [
			"import { x } from 'viem'",
			"// JSON-RPC Account",
			"export const [account] = await x()",
			"// Local Account",
			"export const account = y('0x...')",
		];
		expect(blockVariants(block("config.ts", code), "config.ts")).toEqual([
			{
				label: "config.ts (// JSON-RPC Account)",
				file: "config.ts",
				lines: [code[0], code[1], code[2]],
				lineMap: [11, 12, 13],
				end: 16,
			},
			{
				label: "config.ts (// Local Account)",
				file: "config.ts",
				lines: [code[0], code[3], code[4]],
				lineMap: [11, 14, 15],
				end: 16,
			},
		]);
	});

	test.each([
		["a single marker", ["// JSON-RPC Account", "a()"]],
		[
			"the markers swapped",
			["// Local Account", "a()", "// JSON-RPC Account", "b()"],
		],
		[
			"a blank line after a marker",
			["// JSON-RPC Account", "", "// Local Account", "b()"],
		],
		[
			"extra marker text",
			["// JSON-RPC Account", "a()", "// Local Account (Private Key)", "b()"],
		],
		[
			"no statement after the last marker",
			["// JSON-RPC Account", "a()", "// Local Account"],
		],
	])("reports %s as a parse error", (_, code) => {
		expect(blockVariants(block("config.ts", code), "config.ts")).toMatchObject({
			line: 11,
		});
	});

	test("keeps ordinary comments that start with the marker words", () => {
		const code = [
			"// Local accounts sign locally, so no wallet is needed.",
			"a()",
			"// JSON-RPC Account (Browser Extension) is used below.",
			"b()",
		];
		expect(blockVariants(block("config.ts", code), "config.ts")).toEqual([
			{
				label: "config.ts",
				file: "config.ts",
				lines: code,
				lineMap: [11, 12, 13, 14],
				end: 15,
			},
		]);
	});
});

test("moduleSource appends `export {}` only to blocks without import/export", () => {
	expect(moduleSource(["a()"], "example.ts")).toBe("a()\nexport {}");
	expect(moduleSource(["import { a } from 'viem'"], "example.ts")).toBe(
		"import { a } from 'viem'",
	);
});

describe("disallowedConstructs", () => {
	const notAllowed = (line: number, construct: string) => ({
		line,
		message: `\`${construct}\` is not allowed in doc examples`,
	});

	test("reports escape hatches and leaking declarations, not words in comments", () => {
		expect(
			disallowedConstructs(
				block(undefined, [
					"// @ts-ignore", // 11
					"const a = b as any", // 12
					"declare global {", // 13
					"  interface Window { x: 1 }", // 14
					"}", // 15
					"declare module 'viem' {}", // 16
					"/* @ts-expect-error */ c() // @ts-nocheck", // 17
					"// works as any client; declare module 'x' {}", // 18
					"const d = e as unknown", // 19
				]),
			),
		).toEqual([
			notAllowed(11, "@ts-ignore"),
			notAllowed(12, "any"),
			notAllowed(13, "declare global"),
			notAllowed(16, "declare module"),
			notAllowed(17, "@ts-expect-error"),
			notAllowed(17, "@ts-nocheck"),
		]);
	});

	test("reports every `any` type and double cast, not the words in comments or strings", () => {
		expect(
			disallowedConstructs(
				block(undefined, [
					"declare const x: any", // 11
					"const c: any = 1", // 12
					"const d = <any>x", // 13
					"function f(a: Array<any>) {}", // 14
					"const e = x as unknown as bigint", // 15
					"const g = (<unknown>x) as bigint", // 16
					"const h = 'x: any, y as unknown as T'", // 17
					"// const i: any = x as unknown as T", // 18
					"const j = x as unknown", // 19
				]),
			),
		).toEqual([
			notAllowed(11, "any"),
			notAllowed(12, "any"),
			notAllowed(13, "any"),
			notAllowed(14, "any"),
			notAllowed(15, "as unknown as"),
			notAllowed(16, "as unknown as"),
		]);
	});
});

test("mapDiagnostics maps a diagnostic to its markdown line, and keeps the others outside", () => {
	const source = {
		page: "a.md",
		context: "group starting at line 2",
		label: "",
		lineMap: [4, 5, 7],
		end: 8,
		combination: "a.md/L2-1",
	};
	const diagnostics = [
		"a.md/L2-1/example.ts(3,9): error TS2322: Type 'string' is not assignable to type 'bigint'.",
		"a.md/L2-1/example.ts(4,1): error TS1128: Declaration or statement expected.",
		"node_modules/viem/_types/x.d.ts(1,1): error TS2300: Duplicate identifier 'y'.",
		"error TS5023: Unknown compiler option 'z'.",
	];
	const output = [
		diagnostics[0],
		"  Elaboration.",
		diagnostics[1],
		diagnostics[2],
		"  More.",
		diagnostics[3],
		"",
	].join("\n");
	expect(
		mapDiagnostics(
			diagnostics,
			output,
			new Map([["a.md/L2-1/example.ts", source]]),
		),
	).toEqual({
		mapped: [
			{
				source,
				line: 7,
				text: "TS2322: Type 'string' is not assignable to type 'bigint'.",
				details: ["  Elaboration."],
			},
			{
				source,
				line: 8,
				text: "TS1128: Declaration or statement expected.",
				details: [],
			},
		],
		unmapped: [`${diagnostics[2]}\n  More.`, diagnostics[3]],
	});
});

describe("fragments", () => {
	test("packageImports keeps only package imports, at their original lines", () => {
		const imports = packageImports(
			block(undefined, [
				"import { a } from 'viem'; const x = a()",
				"import {",
				"  b,",
				"} from '@mantleio/viem' // [!code focus]",
				"import { c } from './config'",
				"b(c)",
			]),
		);
		expect(imports?.split("\n").map((l) => l.trimEnd())).toEqual([
			"import { a } from 'viem';",
			"import {",
			"  b,",
			"} from '@mantleio/viem'",
			"",
			"",
		]);
		expect(
			packageImports(block(undefined, ["import { c } from './config'"])),
		).toBeUndefined();
	});

	test("syntaxErrors reports at the markdown line", () => {
		expect(
			syntaxErrors(
				block(
					undefined,
					["f({", "  a: 1 // [!code focus]", "  b: 2,", "})"],
					20,
				),
			),
		).toEqual([{ line: 23, text: "TS1005: ',' expected." }]);
	});
});
