import { describe, expect, it } from "vitest";
import { languageOf } from "./languages";
import { type AskTool, canCheck, checkSyntax, tidyJson } from "./syntaxCheck";

const NO_TOOL: AskTool = async () => null;

/** Each problem as "what is marked: message". */
async function check(name: string, text: string, ask = NO_TOOL) {
  const { problems } = await checkSyntax(text, languageOf(name), name, ask);
  return problems.map(({ from, to, message }) => `${text.slice(from, to)}: ${message}`);
}

const CLEAN: Record<string, string> = {
  "a.json": '{"a": [1, true, null], "b": "\\u00e9"}\n',
  "a.jsonc": '// note\n{"a": 1, /* b */ "c": [2,],}\n',
  "tsconfig.json": '{\n  // note\n  "strict": true,\n}\n',
  "a.yaml": "a: 1\nb:\n  - x\n  - !Ref y\n---\nc: |\n  text\n",
  "a.toml": 'a = 1\n[b]\nc = "x"\nd = 2026-12-31\n',
  "a.xml": '<?xml version="1.0"?>\n<a b="1"><c/></a>\n',
  "a.js": "#!/usr/bin/env node\nconst a = <b c={1}>x</b>;\nif (a < 1 && 2 > a) f?.(a ?? 1n);\n",
  "module.js": 'import a from "a";\nawait a;\nexport default class { #b = 1 }\n',
  "common.js": 'const a = require("a");\nif (a) return;\nwith (a) b();\n',
  "a.ts": "type A<T> = { a?: T };\nconst b = (c: A<string>): c is A<string> => !!c;\nenum D { E }\n",
  "a.tsx": "const a = <T,>(b: T) => <p>{b as string}</p>;\n",
  "a.html": "<!doctype html>\n<ul><li>one<li>two</ul><p>a<br><img src=a>\n<script>let a = 1;</script>\n",
  "a.css": "@media (width > 1px) { a:hover > b { color: red; --x: 1 } }\n",
  "a.scss": "$a: 1px;\n@mixin b($c) { d { &:hover { width: $c + $a; } } }\n",
  "a.rs": "fn main() { let a: Vec<&'static str> = vec![\"x\"]; println!(\"{}\", a[0]); }\n",
  "a.php": "<p><?php foreach ([1] as $a) { echo $a; } ?></p>\n",
};

describe("checking syntax", () => {
  it.each(Object.entries(CLEAN))("finds nothing in a correct %s", async (name, text) => {
    expect(await check(name, text)).toEqual([]);
  });

  it.each([
    ["a.json", '{"a": 1,}', [",: A comma may not follow the last entry"]],
    ["a.json", '{"a": 1 "b": 2}', ['"b": A comma is missing before this']],
    ["a.json", "{\"a\": 1, // b\n\"c\": 2}", ["// b: JSON does not allow comments"]],
    ["a.json", '{"a": [1, 2}', ["}: This does not close the bracket that is open"]],
    ["a.js", "const a = 1;\nlet = = 2;", ["=: Unexpected token"]],
    ["a.toml", "a = 1\na = 2\n", [expect.stringMatching(/redefine/i)]],
    ["a.yaml", "a: 1\na: 2\n", [expect.stringContaining("Map keys must be unique")]],
    ["a.yaml", "a: [1, 2\nb: 3\n", expect.arrayContaining([expect.any(String)])],
    ["a.xml", "<a>\n<b></a>\n", [expect.any(String)]],
  ])("says what is wrong in %s: %s", async (name, text, expected) => {
    expect(await check(name, text)).toEqual(expected);
  });

  it.each([
    ["a.ts", "function a( {\n  return 1;\n}\n"],
    ["a.html", "<div><b>a</div>\n"],
    ["a.css", "a { color: red;\nb } }\n"],
    ["a.rs", "fn main() { let = 1; }\n"],
    ["a.php", "<?php if ($a { echo 1; }\n"],
  ])("finds broken structure in %s", async (name, text) => {
    expect((await check(name, text)).length).toBeGreaterThan(0);
  });

  it("asks a program on the PC where that knows best", async () => {
    const ask: AskTool = async (tool) => [{ from: 0, to: 1, message: `from ${tool}` }];
    expect(await check("a.py", "x", ask)).toEqual(["x: from python"]);
    expect(await check("a.ps1", "x", ask)).toEqual(["x: from powershell"]);
    const { note, isSkipped } = await checkSyntax("x", languageOf("a.ps1"), "a.ps1", NO_TOOL);
    expect(isSkipped).toBe(true);
    expect(note).toContain("needs Windows PowerShell on this PC");
  });

  it("tidies up JSON, keeps its comments, and refuses broken JSON", async () => {
    const tidy = (name: string, text: string, indent = "  ") => tidyJson(text, languageOf(name), name, indent);
    expect(await tidy("a.json", '{"a":[1,{"b":2}],"c":{}}')).toBe(
      '{\n  "a": [\n    1,\n    {\n      "b": 2\n    }\n  ],\n  "c": {}\n}',
    );
    expect(await tidy("a.jsonc", '{// x\n"a":1}', "\t")).toBe('{ // x\n\t"a": 1\n}');
    expect(await tidy("a.json", '{"a":1,}')).toBeNull();
  });

  it("does not offer to check what it cannot", () => {
    const can = (name: string) => canCheck(languageOf(name), name);
    expect(["a.txt", "a.svelte", "a.rb", "a.md", "a.c", "a.go"].filter(can)).toEqual([]);
    expect(Object.keys(CLEAN).filter(can)).toEqual(Object.keys(CLEAN));
  });
});
