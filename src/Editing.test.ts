import { waitFor } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import { editor, select, shownText, startWith, type } from "./test/app";

describe("editing", () => {
  it("shows line numbers", async () => {
    await startWith("a\nb\nc");
    const numbers = [...document.querySelectorAll(".cm-lineNumbers .cm-gutterElement")]
      .filter((element) => (element as HTMLElement).style.visibility !== "hidden")
      .map((element) => element.textContent);
    expect(numbers).toEqual(["1", "2", "3"]);
  });

  it("indents a new line like the one before, and deeper after an opening line", async () => {
    const app = await startWith("def f():\n    pass", "C:/Files/a.py");
    await waitFor(() => expect(editor()).toHaveAttribute("data-language", "python"));
    select([2, 9]);
    await app.user.keyboard("{Enter}");
    type("if x:");
    await app.user.keyboard("{Enter}");
    type("y");
    expect(shownText()).toBe("def f():\n    pass\n    if x:\n        y");
  });

  it("marks the matching bracket", async () => {
    await startWith("(a)");
    select([1, 1]);
    const marked = [...document.querySelectorAll(".cm-matchingBracket")];
    expect(marked.map((element) => element.textContent)).toEqual(["(", ")"]);
  });
});

describe("languages", () => {
  it.each([
    ["a.py", "python"],
    ["A.PY", "python"],
    ["a.rs", "rust"],
    ["a.json", "json"],
    ["a.jsonc", "json"],
    ["a.conf", "properties"],
    ["nginx.conf", "nginx"],
    ["extensions.conf", "properties"],
    ["a.cfg", "properties"],
    [".env", "properties"],
    [".env.local", "properties"],
    ["a.reg", "properties"],
    [".editorconfig", "properties"],
    ["a.svelte", "html"],
    [".bashrc", "shell"],
    [".profile", "shell"],
    ["a.bat", "batch"],
    ["a.cmd", "batch"],
    ["Makefile", "makefile"],
  ])("recognises %s", async (name, language) => {
    await startWith("a", `C:/Files/${name}`);
    await waitFor(() => expect(editor()).toHaveAttribute("data-language", language));
  });

  it.each(["a.txt", "a.log", "a.csv", ".gitignore", "a.unknown", "noextension"])(
    "shows %s as plain text",
    async (name) => {
      await startWith("if (a) // b", `C:/Files/${name}`);
      expect(editor()).not.toHaveAttribute("data-language");
    },
  );

  const colouredParts = () =>
    [...editor().querySelectorAll(".cm-line span")].map((element) => element.textContent);

  it.each([
    ["a.jsonc", '{ "a": 1 } // note', ['"a"', "1", "// note"]],
    ["a.bat", 'REM note\nif exist "%TEMP%" goto end\n:end', ["REM note", "if", "goto", ":end"]],
    ["Dockerfile", "FROM alpine # note", ["FROM"]],
    ["Makefile", "# note\nCC := gcc\nall: a.o\n\t$(CC) a.o", ["# note", "CC", "all", "$(CC)"]],
  ])("colours %s", async (name, text, parts) => {
    await startWith(text, `C:/Files/${name}`);
    await waitFor(() => expect(colouredParts()).toEqual(expect.arrayContaining(parts)));
  });
});
