import { screen, waitFor } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import {
  editor,
  NOTE,
  save,
  select,
  shownText,
  start,
  startWith,
  tabs,
  type,
  view,
} from "./test/app";

describe("the status bar", () => {
  const status = () => screen.getByRole("contentinfo", { name: "Status bar" });
  const position = () => screen.getByRole("button", { name: /^Line \d/ }).textContent?.trim();
  const endings = () => screen.getByTitle(/^Switch every line ending/);
  const language = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Language" });

  it("follows the cursor", async () => {
    await startWith("one\ntwo");
    expect(position()).toBe("Line 1, column 1");
    select([2, 3]);
    await waitFor(() => expect(position()).toBe("Line 2, column 3"));
  });

  it.each([
    ["utf-8", false, "UTF-8"],
    ["utf-8", true, "UTF-8 with BOM"],
    ["utf-16le", true, "UTF-16 LE with BOM"],
    ["windows-1252", false, "Windows-1252"],
  ] as const)("shows the encoding: %s, %s", async (encoding, bom, name) => {
    await startWith({ text: "a", format: { encoding, bom } });
    expect(status()).toHaveTextContent(name);
    expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });

  it.each([
    ["a\r\nb", "CRLF"],
    ["a\nb", "LF"],
    ["a\rb", "CR"],
    ["a\nb\r\nc\n", "Mixed (LF, CRLF)"],
    ["a", "CRLF"],
  ])("shows the line endings of %j", async (text, name) => {
    await startWith(text);
    expect(endings()).toHaveTextContent(name);
  });

  it("switches all line endings, only on disk once saved, and undo brings them back", async () => {
    const original = "a\r\nb\nc\rd\r\n";
    const app = await startWith(original);
    await app.user.click(endings());
    expect(endings()).toHaveTextContent(/^CRLF$/);
    await app.user.click(endings());
    expect(endings()).toHaveTextContent(/^LF$/);
    await waitFor(() => expect(tabs()).toEqual(["note.txt ●"]));
    expect(app.fake.text(NOTE)).toBe(original);
    select([2, 1]);
    type("new\n");
    await save(app);
    expect(app.fake.text(NOTE)).toBe("a\nnew\nb\nc\nd\n");

    await app.user.keyboard("{Control>}zzz{/Control}");
    await save(app);
    expect(app.fake.text(NOTE)).toBe(original);
    await app.user.keyboard("{Control>}yyy{/Control}");
    await save(app);
    expect(app.fake.text(NOTE)).toBe("a\nnew\nb\nc\nd\n");
  });

  it("is not a change to switch the endings of a file without line breaks", async () => {
    const app = await startWith("a");
    await app.user.keyboard("{Control>}{Shift>}e{/Shift}{/Control}");
    expect(endings()).toHaveTextContent(/^LF$/);
    expect(tabs()).toEqual(["note.txt"]);
    select([1, 2]);
    type("\nb");
    await save(app);
    expect(app.fake.text(NOTE)).toBe("a\nb");
  });

  it("lets me pick a language, which stays under another name", async () => {
    const app = await startWith("a");
    expect(language()).toHaveDisplayValue("Plain text");
    await app.user.keyboard("{Control>}m{/Control}");
    expect(language()).toHaveFocus();
    await app.user.selectOptions(language(), "Python");
    await waitFor(() => expect(editor()).toHaveAttribute("data-language", "python"));
    expect(editor()).toHaveFocus();

    app.fake.pickToSave("C:/Files/copy.rs");
    await app.user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");
    await waitFor(() => expect(tabs()).toEqual(["copy.rs"]));
    expect(language()).toHaveDisplayValue("Python");

    await app.user.selectOptions(language(), "Plain text");
    await waitFor(() => expect(editor()).not.toHaveAttribute("data-language"));
  });

  it.each([
    ["a.py", "Python"],
    ["a.jsonc", "JSON with comments"],
    ["a.bat", "Batch"],
    ["Makefile", "Makefile"],
  ])("names the language of %s", async (name, expected) => {
    await startWith("a", `C:/Files/${name}`);
    expect(language()).toHaveDisplayValue(expected);
  });
});

describe("going to a line", () => {
  const field = () => screen.getByRole("textbox", { name: "Line" });

  it.each([
    ["3", [3, 1]],
    ["2:3", [2, 3]],
    ["99", [4, 1]],
    ["2:99", [2, 5]],
    ["0", [1, 1]],
  ] as const)("%s", async (typed, [line, column]) => {
    const app = await startWith("1234\n1234\n1234\n1234");
    await app.user.keyboard("{Control>}g{/Control}");
    await app.user.type(field(), `${typed}{Enter}`);
    expect(screen.getByRole("button", { name: `Line ${line}, column ${column}` })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Go to line" })).not.toBeInTheDocument();
    expect(editor()).toHaveFocus();
  });

  it("refuses anything else, and closes with Esc", async () => {
    const app = await startWith("a\nb");
    await app.user.click(screen.getByRole("button", { name: /^Line 1/ }));
    await app.user.type(field(), "x{Enter}");
    expect(field()).toBeInvalid();
    await app.user.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: "Go to line" })).not.toBeInTheDocument();
    expect(editor()).toHaveFocus();
  });
});

describe("word wrap", () => {
  const wraps = () => editor().classList.contains("cm-lineWrapping");

  it.each([
    ["a.txt", true],
    ["A.LOG", true],
    ["a.py", false],
    ["a.csv", false],
  ])("starts right for %s", async (name, expected) => {
    await startWith("a", `C:/Files/${name}`);
    expect(wraps()).toBe(expected);
  });

  it("has a switch for each tab, and otherwise follows the name", async () => {
    const app = start({ "C:/a.py": "a" });
    expect(wraps()).toBe(true);
    app.fake.pickToSave("C:/new.py");
    await save(app);
    await waitFor(() => expect(wraps()).toBe(false));
    await app.user.keyboard("{Alt>}z{/Alt}");
    expect(wraps()).toBe(true);
    app.fake.arrive("C:/a.py");
    await waitFor(() => expect(tabs()).toEqual(["new.py", "a.py"]));
    await waitFor(() => expect(wraps()).toBe(false));
    await app.user.keyboard("{Control>}{Tab}{/Control}");
    await waitFor(() => expect(wraps()).toBe(true));
  });
});

describe("zoom", () => {
  it("goes in, out and back", async () => {
    const { user } = await startWith("a");
    const zoom = () =>
      getComputedStyle(view().dom.parentElement as HTMLElement).getPropertyValue("--zoom");
    expect(zoom()).toBe("1");
    await user.keyboard("{Control>}={/Control}{Control>}+{/Control}");
    expect(zoom()).toBe("1.25");
    await user.keyboard("{Control>}0---{/Control}");
    expect(zoom()).toBe("0.7");
    await user.keyboard("{Control>}------{/Control}");
    expect(zoom()).toBe("0.5");
  });
});

describe("the Tab key", () => {
  it.each([
    ["4 spaces without a style to copy", "a\nb\n", "    "],
    ["2 spaces", "a\n  b\n    c\n  d\n", "  "],
    ["tabs", "a\n\tb\n\t\tc\n", "\t"],
    ["2 spaces despite one aligned line", "a\n  b\nc\n  d\n       e\n", "  "],
    ["4 spaces despite comments", "/*\n * x\n */\na\n    b\n", "    "],
  ])("uses %s", async (_, text, expected) => {
    const app = await startWith(text, "C:/a.unknown");
    select([1, 1]);
    await app.user.keyboard("{Tab}");
    expect(shownText()).toBe(expected + text);
  });

  it("fills up to the next step, and moves selected lines in and out", async () => {
    const app = await startWith("ab\ncd");
    select([1, 3]);
    await app.user.keyboard("{Tab}");
    expect(shownText()).toBe("ab  \ncd");
    select([1, 1], [2, 2]);
    await app.user.keyboard("{Tab}");
    expect(shownText()).toBe("    ab  \n    cd");
    await app.user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(shownText()).toBe("ab  \ncd");
  });

  it("copies the style of a line that was just typed", async () => {
    const app = start();
    type("a\n\tb\n");
    await app.user.keyboard("{Tab}");
    expect(shownText()).toBe("a\n\tb\n\t");
  });
});
