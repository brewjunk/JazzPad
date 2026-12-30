import { EditorView } from "@codemirror/view";
import { render, screen, waitFor, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App.svelte";
import type { FileContents } from "./lib/ipc";
import { createFakeIpc } from "./test/fakeIpc";

const NOTE = "C:/Files/note.txt";

function start(files: Record<string, string | FileContents> = {}) {
  const fake = createFakeIpc(files);
  render(App, { props: { ipc: fake.ipc } });
  return { fake, user: userEvent.setup() };
}

async function startWith(text: string | FileContents, path = NOTE) {
  const app = start({ [path]: text });
  app.fake.pickToOpen(path);
  await app.user.keyboard("{Control>}o{/Control}");
  await waitFor(() => expect(app.fake.title).toBe(`${path.split("/").pop()} - JazzPad`));
  return app;
}

const editor = () => screen.getByRole("textbox", { name: "Text editor" });

function view() {
  const found = EditorView.findFromDOM(editor());
  if (!found) throw new Error("The editor is not on screen");
  return found;
}

/** Selects from the start of `from` to the start of `to`, counting lines and columns from 1. */
function select(from: [number, number], to = from) {
  const { doc } = view().state;
  const at = ([line, column]: [number, number]) => doc.line(line).from + column - 1;
  view().dispatch({ selection: { anchor: at(from), head: at(to) } });
}

/** jsdom cannot type into or paste into CodeMirror, so this puts the text in as typing would. */
function type(text: string) {
  const { state } = view();
  view().dispatch(state.replaceSelection(state.toText(text)), { userEvent: "input.type" });
}

const shownText = () => view().state.doc.toString();
const question = () => screen.findByRole("alertdialog");
const noQuestion = () =>
  waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

async function answer(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(within(await question()).getByRole("button", { name }));
}

async function save({ fake, user }: ReturnType<typeof start>) {
  const before = fake.saves;
  await user.keyboard("{Control>}s{/Control}");
  await waitFor(() => expect(fake.saves).toBe(before + 1));
}

describe("starting", () => {
  it("starts with an empty document, ready to type", async () => {
    const { fake } = start();
    expect(shownText()).toBe("");
    expect(editor()).toHaveFocus();
    await waitFor(() => expect(fake.title).toBe("Untitled - JazzPad"));
  });
});

describe("opening and saving", () => {
  it("saves an unedited file exactly as it was", async () => {
    const text = "one\r\ntwo\nthree\rfour  \n\r\n\r\t end";
    const app = await startWith({ text, bom: true });
    expect(shownText()).toBe("one\ntwo\nthree\nfour  \n\n\n\t end");
    await save(app);
    expect(app.fake.text(NOTE)).toBe(text);
    expect(app.fake.bom(NOTE)).toBe(true);
  });

  it("asks where to save a new file once, and uses Windows line endings without a BOM", async () => {
    const app = start();
    type("a\nb\n");
    app.fake.pickToSave("C:/Files/new.py");
    await save(app);
    expect(app.fake.text("C:/Files/new.py")).toBe("a\r\nb\r\n");
    expect(app.fake.bom("C:/Files/new.py")).toBe(false);
    await waitFor(() => expect(app.fake.title).toBe("new.py - JazzPad"));

    type("c");
    await save(app);
    expect(app.fake.text("C:/Files/new.py")).toBe("a\r\nb\r\nc");
    expect(app.fake.suggestedPaths).toHaveLength(1);
  });

  it("saves under another name with Ctrl+Shift+S and leaves the first file alone", async () => {
    const app = await startWith("a");
    type("b");
    app.fake.pickToSave("C:/Files/copy.py");
    await app.user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");
    await waitFor(() => expect(app.fake.title).toBe("copy.py - JazzPad"));
    expect(app.fake.suggestedPaths).toEqual([NOTE]);
    expect(app.fake.text("C:/Files/copy.py")).toBe("ba");
    expect(app.fake.text(NOTE)).toBe("a");
    await waitFor(() => expect(editor()).toHaveAttribute("data-language", "python"));
  });

  it("changes nothing when the user cancels choosing a file", async () => {
    const app = start();
    type("a");
    app.fake.pickToSave(null);
    await app.user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(app.fake.suggestedPaths).toHaveLength(1));
    expect(app.fake.saves).toBe(0);
    expect(app.fake.title).toBe("● Untitled - JazzPad");
  });

  it("reaches every command from the menu, which shows the shortcuts", async () => {
    const app = await startWith("a");
    await app.user.click(screen.getByRole("button", { name: "Menu" }));
    const items = screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());
    expect(items).toEqual(["New Ctrl+N", "Open… Ctrl+O", "Save Ctrl+S", "Save as… Ctrl+Shift+S"]);
    await app.user.click(screen.getByRole("menuitem", { name: /New/ }));
    await waitFor(() => expect(app.fake.title).toBe("Untitled - JazzPad"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("keeps the same editor on screen while the user types", async () => {
    await startWith("a");
    const before = editor();
    type("b");
    select([1, 1]);
    await Promise.resolve();
    expect(editor()).toBe(before);
  });

  it("asks before replacing text typed while a slow file was opening", async () => {
    const app = await startWith("a");
    app.fake.pickToOpen("C:/Files/slow.txt");
    const finishOpening = app.fake.openSlowly("C:/Files/slow.txt", "slow");
    await app.user.keyboard("{Control>}o{/Control}");
    type("b");
    finishOpening();
    await answer(app.user, "Cancel");
    await noQuestion();
    expect(shownText()).toBe("ba");
  });

  it("marks unsaved changes until they are saved or undone", async () => {
    const app = await startWith("a");
    type("b");
    await waitFor(() => expect(app.fake.title).toBe("● note.txt - JazzPad"));
    await app.user.keyboard("{Control>}z{/Control}");
    await waitFor(() => expect(app.fake.title).toBe("note.txt - JazzPad"));
    type("b");
    await save(app);
    await waitFor(() => expect(app.fake.title).toBe("note.txt - JazzPad"));
  });
});

describe("line endings", () => {
  it("keeps the endings of untouched lines and gives new lines the most common one", async () => {
    const app = await startWith("a\nb\r\nc\nd\re\n");
    select([2, 2]);
    await app.user.keyboard("{Enter}");
    type("x\r\ny");
    await save(app);
    expect(app.fake.text(NOTE)).toBe("a\nb\nx\ny\r\nc\nd\re\n");
  });

  it("does not confuse identical lines that end differently", async () => {
    const app = await startWith("same\r\nsame\nsame\nsame\r\n");
    select([1, 1], [2, 1]);
    await app.user.keyboard("{Delete}");
    await save(app);
    expect(app.fake.text(NOTE)).toBe("same\nsame\nsame\r\n");
  });

  it("brings the endings back with undo, and again after redo", async () => {
    const original = "a\nb\r\nc\rd\ne\n";
    const app = await startWith(original);
    select([1, 1], [4, 1]);
    await app.user.keyboard("{Delete}");
    select([1, 1]);
    type("new\n");
    await app.user.keyboard("{Control>}z{/Control}{Control>}z{/Control}");
    await save(app);
    expect(app.fake.text(NOTE)).toBe(original);

    await app.user.keyboard("{Control>}y{/Control}{Control>}y{/Control}");
    await save(app);
    expect(app.fake.text(NOTE)).toBe("new\nd\ne\n");

    await app.user.keyboard("{Control>}z{/Control}{Control>}z{/Control}");
    await save(app);
    expect(app.fake.text(NOTE)).toBe(original);
  });

  it("lets typed text replace a line break of any kind", async () => {
    const original = "a\nb\r\nc\n";
    const app = await startWith(original);
    select([2, 2], [3, 1]);
    type("xyz");
    await save(app);
    expect(app.fake.text(NOTE)).toBe("a\nbxyzc\n");
    await app.user.keyboard("{Control>}z{/Control}");
    await save(app);
    expect(app.fake.text(NOTE)).toBe(original);
  });

  it.each([
    ["an Enter after a lone CR", "a\rb\nc\n", [2, 1], [2, 1], "{Enter}", "a\n\nb\nc\n"],
    ["emptying a line after a lone CR", "a\rX\n\nc\n", [2, 1], [2, 2], "{Delete}", "a\n\n\nc\n"],
  ] as const)("never merges two line breaks: %s", async (_, text, from, to, key, expected) => {
    const app = await startWith(text);
    select([...from], [...to]);
    await app.user.keyboard(key);
    expect(shownText()).toBe(expected);
    await save(app);
    expect(app.fake.text(NOTE)?.replace(/\r\n?/g, "\n")).toBe(expected);
  });

  it("counts a changed line ending as an unsaved change", async () => {
    const app = await startWith("a\nb\r\nc\n");
    select([2, 2], [3, 1]);
    type("\n");
    expect(shownText()).toBe("a\nb\nc\n");
    await waitFor(() => expect(app.fake.title).toBe("● note.txt - JazzPad"));
  });
});

describe("unsaved changes", () => {
  it.each(["New", "Open", "closing the window"])("asks before %s loses them", async (action) => {
    const app = await startWith("a");
    app.fake.pickToOpen(NOTE);
    type("b");
    let closed: Promise<boolean> | undefined;
    const act = async () => {
      if (action === "New") await app.user.keyboard("{Control>}n{/Control}");
      else if (action === "Open") await app.user.keyboard("{Control>}o{/Control}");
      else closed = app.fake.closeWindow();
    };

    await act();
    expect(await question()).toHaveTextContent("note.txt");
    await answer(app.user, "Cancel");
    await noQuestion();
    expect(shownText()).toBe("ba");
    if (closed) expect(await closed).toBe(false);

    await act();
    await answer(app.user, "Don't save");
    await noQuestion();
    if (closed) expect(await closed).toBe(true);
    else await waitFor(() => expect(shownText()).toBe(action === "New" ? "" : "a"));
    expect(app.fake.text(NOTE)).toBe("a");
  });

  it("can save them on the way out", async () => {
    const app = await startWith("a");
    type("b");
    const closed = app.fake.closeWindow();
    await answer(app.user, "Save");
    expect(await closed).toBe(true);
    expect(app.fake.text(NOTE)).toBe("ba");
  });

  it("keeps the window open when saving fails or is cancelled", async () => {
    const app = start();
    type("b");
    app.fake.pickToSave(null);
    const cancelled = app.fake.closeWindow();
    await answer(app.user, "Save");
    expect(await cancelled).toBe(false);

    app.fake.pickToSave(NOTE);
    app.fake.fail(NOTE, "The disk is full.");
    const failed = app.fake.closeWindow();
    await answer(app.user, "Save");
    expect(await question()).toHaveTextContent("The disk is full.");
    await answer(app.user, "Cancel");
    expect(await failed).toBe(false);
    expect(shownText()).toBe("b");
  });

  it("does not ask when there are none", async () => {
    const { fake } = await startWith("a");
    expect(await fake.closeWindow()).toBe(true);
  });

  it("cancels with Esc, and keeps the shortcuts quiet while asking", async () => {
    const app = await startWith("a");
    type("b");
    await app.user.keyboard("{Control>}n{/Control}");
    await question();
    await app.user.keyboard("{Control>}s{/Control}{Escape}");
    await noQuestion();
    expect(app.fake.saves).toBe(0);
    expect(shownText()).toBe("ba");
    await waitFor(() => expect(editor()).toHaveFocus());
  });
});

describe("failures", () => {
  it("says why a file cannot be opened, and keeps the current one", async () => {
    const app = await startWith("a");
    app.fake.fail("C:/Files/old.txt", "This file is not UTF-8 text.");
    app.fake.pickToOpen("C:/Files/old.txt");
    await app.user.keyboard("{Control>}o{/Control}");
    const message = await question();
    expect(message).toHaveTextContent("old.txt");
    expect(message).toHaveTextContent("This file is not UTF-8 text.");
    await answer(app.user, "OK");
    await noQuestion();
    expect(shownText()).toBe("a");
    expect(app.fake.title).toBe("note.txt - JazzPad");
  });

  it("offers Save as when a file is read-only", async () => {
    const app = await startWith("a");
    type("b");
    app.fake.fail(NOTE, "The file is read-only.");
    app.fake.pickToSave("C:/Files/copy.txt");
    await app.user.keyboard("{Control>}s{/Control}");
    expect(await question()).toHaveTextContent("The file is read-only.");
    await answer(app.user, "Save as…");
    await waitFor(() => expect(app.fake.title).toBe("copy.txt - JazzPad"));
    expect(app.fake.text("C:/Files/copy.txt")).toBe("ba");
    expect(app.fake.text(NOTE)).toBe("a");
  });
});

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
