import { EditorView } from "@codemirror/view";
import { render, screen, waitFor, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App.svelte";
import { type FileContents, NEW_FILE_FORMAT } from "./lib/ipc";
import { createFakeIpc } from "./test/fakeIpc";
import { useWindowsTheme } from "./test/theme";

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
const tabs = () => screen.getAllByRole("tab").map((tab) => tab.textContent?.trim());
const activeTab = () => screen.getByRole("tab", { selected: true }).textContent?.trim();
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
    const format = { encoding: "utf-16le", bom: true } as const;
    const app = await startWith({ text, format });
    expect(shownText()).toBe("one\ntwo\nthree\nfour  \n\n\n\t end");
    await save(app);
    expect(app.fake.text(NOTE)).toBe(text);
    expect(app.fake.format(NOTE)).toEqual(format);
  });

  it("asks where to save a new file once, and uses Windows line endings without a BOM", async () => {
    const app = start();
    type("a\nb\n");
    app.fake.pickToSave("C:/Files/new.py");
    await save(app);
    expect(app.fake.text("C:/Files/new.py")).toBe("a\r\nb\r\n");
    expect(app.fake.format("C:/Files/new.py")).toEqual({ encoding: "utf-8", bom: false });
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
    expect(items).toEqual([
      "New Ctrl+N",
      "Open… Ctrl+O",
      "Save Ctrl+S",
      "Save as… Ctrl+Shift+S",
      "Close tab Ctrl+W",
      "Next tab Ctrl+Tab",
      "Previous tab Ctrl+Shift+Tab",
      "Dark theme Ctrl+Shift+L",
    ]);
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

  it("keeps text typed while a slow file was opening", async () => {
    const app = start();
    app.fake.pickToOpen("C:/Files/slow.txt");
    const finishOpening = app.fake.openSlowly("C:/Files/slow.txt", "slow");
    await app.user.keyboard("{Control>}o{/Control}");
    type("b");
    finishOpening();
    await waitFor(() => expect(shownText()).toBe("slow"));
    expect(tabs()).toEqual(["Untitled ●", "slow.txt"]);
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

describe("encodings", () => {
  const format = { encoding: "windows-1252", bom: false } as const;

  it("asks before converting a file to UTF-8, and cancelling changes nothing", async () => {
    const app = await startWith({ text: "caf\u00e9", format });
    type("\u2192 ");
    await app.user.keyboard("{Control>}s{/Control}");
    expect(await question()).toHaveTextContent("Convert note.txt to UTF-8?");
    expect(await question()).toHaveTextContent("\u2192");
    await answer(app.user, "Cancel");
    await noQuestion();
    expect(app.fake.text(NOTE)).toBe("caf\u00e9");
    expect(shownText()).toBe("\u2192 caf\u00e9");
    expect(tabs()).toEqual(["note.txt \u25cf"]);

    await app.user.keyboard("{Control>}s{/Control}");
    await answer(app.user, "Convert and save");
    await waitFor(() => expect(tabs()).toEqual(["note.txt"]));
    expect(app.fake.text(NOTE)).toBe("\u2192 caf\u00e9");
    expect(app.fake.format(NOTE)).toEqual(NEW_FILE_FORMAT);

    // It is a UTF-8 file from now on, so there is nothing more to ask.
    type("\u2190 ");
    await save(app);
    expect(app.fake.format(NOTE)).toEqual(NEW_FILE_FORMAT);
  });

  it("keeps the encoding when every character fits, also under another name", async () => {
    const app = await startWith({ text: "caf\u00e9", format });
    type("\u00fc");
    app.fake.pickToSave("C:/Files/copy.txt");
    await app.user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");
    await waitFor(() => expect(app.fake.text("C:/Files/copy.txt")).toBe("\u00fccaf\u00e9"));
    expect(app.fake.format("C:/Files/copy.txt")).toEqual(format);
  });

  it("keeps the window open when a conversion is cancelled on the way out", async () => {
    const app = await startWith({ text: "a", format });
    type("\u2192");
    const closed = app.fake.closeWindow();
    await answer(app.user, "Save all");
    await waitFor(async () => expect(await question()).toHaveTextContent("Convert"));
    await answer(app.user, "Cancel");
    expect(await closed).toBe(false);
    expect(app.fake.saves).toBe(0);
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
  /** Two files with changes, one without, and a new file with text. */
  async function startWithUnsavedFiles() {
    const app = start({ "C:/a.txt": "a", "C:/b.txt": "b", "C:/c.txt": "c" });
    app.fake.pickToOpen("C:/a.txt", "C:/b.txt", "C:/c.txt");
    await app.user.keyboard("{Control>}o{/Control}");
    await waitFor(() => expect(tabs()).toHaveLength(3));
    type("1");
    await app.user.click(screen.getByRole("tab", { name: /a.txt/ }));
    type("2");
    await app.user.keyboard("{Control>}n{/Control}");
    type("3");
    await waitFor(() => expect(tabs()).toEqual(["a.txt ●", "b.txt", "c.txt ●", "Untitled ●"]));
    return app;
  }

  it("lists them all in one warning before the window closes", async () => {
    const app = await startWithUnsavedFiles();
    await app.user.click(screen.getByRole("button", { name: "Close" }));
    const warning = within(await question());
    expect(warning.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "C:/a.txt",
      "C:/c.txt",
      "Untitled",
    ]);
    expect(warning.getAllByRole("button").map((button) => button.textContent?.trim())).toEqual([
      "Don't save",
      "Cancel",
      "Save all",
    ]);
    await answer(app.user, "Cancel");
    expect(await app.fake.closed).toBe(false);
    expect(tabs()).toHaveLength(4);

    const closed = app.fake.closeWindow();
    await answer(app.user, "Don't save");
    expect(await closed).toBe(true);
    expect(app.fake.saves).toBe(0);
  });

  it("can save them all on the way out", async () => {
    const app = await startWithUnsavedFiles();
    app.fake.pickToSave("C:/new.txt");
    const closed = app.fake.closeWindow();
    await answer(app.user, "Save all");
    expect(await closed).toBe(true);
    const saved = ["C:/a.txt", "C:/b.txt", "C:/c.txt", "C:/new.txt"].map(app.fake.text);
    expect(saved).toEqual(["2a", "b", "1c", "3"]);
  });

  it("asks before a changed tab closes", async () => {
    const app = await startWithUnsavedFiles();
    const closeC = () => app.user.click(screen.getByRole("button", { name: "Close c.txt" }));
    await closeC();
    expect(await question()).toHaveTextContent("Save changes to c.txt?");
    // The file in question is on screen.
    expect(shownText()).toBe("1c");
    await answer(app.user, "Cancel");
    expect(tabs()).toHaveLength(4);

    await closeC();
    await answer(app.user, "Don't save");
    await waitFor(() => expect(tabs()).toEqual(["a.txt ●", "b.txt", "Untitled ●"]));
    expect(app.fake.text("C:/c.txt")).toBe("c");

    await app.user.click(screen.getByRole("button", { name: "Close a.txt" }));
    await answer(app.user, "Save");
    await waitFor(() => expect(tabs()).toEqual(["b.txt", "Untitled ●"]));
    expect(app.fake.text("C:/a.txt")).toBe("2a");
  });

  it("keeps the window open when saving fails or is cancelled", async () => {
    const app = start();
    type("b");
    app.fake.pickToSave(null);
    const cancelled = app.fake.closeWindow();
    await answer(app.user, "Save all");
    expect(await cancelled).toBe(false);

    app.fake.pickToSave(NOTE);
    app.fake.fail(NOTE, "The disk is full.");
    const failed = app.fake.closeWindow();
    await answer(app.user, "Save all");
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
    await app.user.keyboard("{Control>}w{/Control}");
    await question();
    await app.user.keyboard("{Control>}s{/Control}{Control>}n{/Control}{Escape}");
    await noQuestion();
    expect(app.fake.saves).toBe(0);
    expect(tabs()).toHaveLength(1);
    expect(shownText()).toBe("ba");
    await waitFor(() => expect(editor()).toHaveFocus());
  });
});

describe("tabs", () => {
  async function startWithFiles(...names: string[]) {
    const paths = names.map((name) => `C:/${name}`);
    const app = start(Object.fromEntries(paths.map((path) => [path, `text of ${path}`])));
    app.fake.pickToOpen(...paths);
    await app.user.keyboard("{Control>}o{/Control}");
    await waitFor(() => expect(tabs()).toEqual(names));
    return app;
  }

  it("keeps the text, undo history and cursor of each file", async () => {
    const app = await startWithFiles("a.txt", "b.txt");
    type("new ");
    select([1, 3]);
    await app.user.click(screen.getByRole("tab", { name: "a.txt" }));
    expect(shownText()).toBe("text of C:/a.txt");
    expect(editor()).toHaveFocus();
    await app.user.keyboard("{Control>}z{/Control}");
    expect(shownText()).toBe("text of C:/a.txt");

    await app.user.click(screen.getByRole("tab", { name: /b.txt/ }));
    expect(shownText()).toBe("new text of C:/b.txt");
    expect(view().state.selection.main.head).toBe(2);
    await app.user.keyboard("{Control>}z{/Control}");
    expect(shownText()).toBe("text of C:/b.txt");
  });

  it("goes round with Ctrl+Tab and Ctrl+Shift+Tab", async () => {
    const app = await startWithFiles("a.txt", "b.txt", "c.txt");
    const visited = [activeTab()];
    for (const keys of ["{Tab}", "{Tab}", "{Shift>}{Tab}{/Shift}", "{Shift>}{Tab}{/Shift}"]) {
      await app.user.keyboard(`{Control>}${keys}{/Control}`);
      visited.push(activeTab());
    }
    expect(visited).toEqual(["c.txt", "a.txt", "b.txt", "a.txt", "c.txt"]);
    expect(shownText()).toBe("text of C:/c.txt");
  });

  it("closes with Ctrl+W or a middle click, and always leaves a document", async () => {
    const app = await startWithFiles("a.txt", "b.txt", "c.txt");
    const middleClick = (name: string) =>
      app.user.pointer({ keys: "[MouseMiddle]", target: screen.getByRole("tab", { name }) });
    await middleClick("a.txt");
    await waitFor(() => expect(tabs()).toEqual(["b.txt", "c.txt"]));
    expect(activeTab()).toBe("c.txt");
    await app.user.keyboard("{Control>}w{/Control}");
    await waitFor(() => expect(tabs()).toEqual(["b.txt"]));
    expect(shownText()).toBe("text of C:/b.txt");
    await app.user.keyboard("{Control>}w{/Control}");
    await waitFor(() => expect(tabs()).toEqual(["Untitled"]));
    expect(shownText()).toBe("");
    expect(editor()).toHaveFocus();
  });

  it("shows the tab of a file that is already open, whatever its path looks like", async () => {
    const app = await startWithFiles("a.txt", "b.txt");
    type("unsaved ");
    app.fake.link("D:/link.txt", "c:/b.txt");
    for (const path of ["c:\\B.TXT", "D:/link.txt"]) {
      await app.user.click(screen.getByRole("tab", { name: "a.txt" }));
      app.fake.pickToOpen(path);
      await app.user.keyboard("{Control>}o{/Control}");
      await waitFor(() => expect(shownText()).toBe("unsaved text of C:/b.txt"));
      expect(tabs()).toHaveLength(2);
    }
  });

  it("does not save over a file that is open in another tab", async () => {
    const app = await startWithFiles("a.txt", "b.txt");
    app.fake.pickToSave("C:/A.txt");
    await app.user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");
    expect(await question()).toHaveTextContent("a.txt is open in another tab");
    app.fake.pickToSave("C:/c.txt");
    await answer(app.user, "Save as…");
    await waitFor(() => expect(tabs()).toEqual(["a.txt", "c.txt"]));
    expect(app.fake.text("C:/a.txt")).toBe("text of C:/a.txt");
    expect(app.fake.text("C:/c.txt")).toBe("text of C:/b.txt");
  });

  it("tells new files apart", async () => {
    const app = start();
    await app.user.keyboard("{Control>}n{/Control}{Control>}n{/Control}");
    await waitFor(() => expect(tabs()).toEqual(["Untitled", "Untitled 2", "Untitled 3"]));
    await app.user.click(screen.getByRole("button", { name: "Close Untitled 2" }));
    await app.user.keyboard("{Control>}n{/Control}");
    await waitFor(() => expect(tabs()).toEqual(["Untitled", "Untitled 3", "Untitled 2"]));
  });
});

describe("opening from Windows", () => {
  const FILES = { "C:/a.txt": "a", "C:/b.txt": "b", "C:/c.txt": "c" };

  /** Starts like after closing with these tabs. `launched` are files from the command line. */
  function startAgain(
    paths: string[],
    active: number | null,
    { launched = [], prepare }: { launched?: string[]; prepare?: (fake: Fake) => void } = {},
  ) {
    const fake = createFakeIpc(FILES);
    fake.tabs = { paths, active };
    prepare?.(fake);
    render(App, { props: { ipc: fake.ipc } });
    if (launched.length > 0) fake.arrive(...launched);
    return { fake, user: userEvent.setup() };
  }
  type Fake = ReturnType<typeof createFakeIpc>;

  it("opens the files that are dropped on it", async () => {
    const app = start(FILES);
    app.fake.arrive("C:/a.txt", "C:/b.txt");
    await waitFor(() => expect(tabs()).toEqual(["a.txt", "b.txt"]));
    app.fake.arrive("c:\\A.TXT");
    await waitFor(() => expect(activeTab()).toBe("a.txt"));
    expect(tabs()).toHaveLength(2);
  });

  it("opens files that arrive during a question once it is answered", async () => {
    const app = start(FILES);
    type("x");
    await app.user.keyboard("{Control>}w{/Control}");
    await question();
    app.fake.arrive("C:/a.txt");
    app.fake.arrive("C:/b.txt");
    await answer(app.user, "Cancel");
    await waitFor(() => expect(tabs()).toEqual(["Untitled ●", "a.txt", "b.txt"]));
  });

  it("remembers the tabs that are open, in order, without new files", async () => {
    const app = start(FILES);
    app.fake.arrive("C:/b.txt", "C:/a.txt", "C:/c.txt");
    await waitFor(() => expect(tabs()).toHaveLength(3));
    await app.user.click(screen.getByRole("tab", { name: "a.txt" }));
    const paths = ["C:/b.txt", "C:/a.txt", "C:/c.txt"];
    await waitFor(() => expect(app.fake.tabs).toEqual({ paths, active: 1 }));
    await app.user.keyboard("{Control>}n{/Control}");
    await waitFor(() => expect(app.fake.tabs).toEqual({ paths, active: null }));

    app.fake.pickToSave("C:/new.txt");
    type("new");
    const closed = app.fake.closeWindow();
    await answer(app.user, "Save all");
    expect(await closed).toBe(true);
    expect(app.fake.tabs).toEqual({ paths: [...paths, "C:/new.txt"], active: 3 });
  });

  it("reopens the last tabs with the same one in front", async () => {
    const { fake } = startAgain(["C:/c.txt", "C:/a.txt", "C:/b.txt"], 1);
    await waitFor(() => expect(tabs()).toEqual(["c.txt", "a.txt", "b.txt"]));
    expect(shownText()).toBe("a");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(fake.tabs.paths).toHaveLength(3);
  });

  it("shows the file it was started with in front of the last tabs", async () => {
    startAgain(["C:/a.txt", "C:/b.txt"], 0, { launched: ["C:/c.txt"] });
    await waitFor(() => expect(tabs()).toEqual(["a.txt", "b.txt", "c.txt"]));
    expect(shownText()).toBe("c");
  });

  it("does not open a last tab twice when started with it", async () => {
    startAgain(["C:/a.txt", "C:/b.txt"], 1, { launched: ["c:\\a.txt"] });
    await waitFor(() => expect(activeTab()).toBe("a.txt"));
    expect(tabs()).toEqual(["a.txt", "b.txt"]);
  });

  it("skips files that are gone, with a notice that blocks nothing", async () => {
    const { fake, user } = startAgain(["C:/gone.txt", "C:/a.txt", "C:/old.txt"], 0);
    await waitFor(() => expect(tabs()).toEqual(["a.txt"]));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Not reopened: gone.txt (The file no longer exists.), old.txt (The file no longer exists.)",
    );
    expect(editor()).toHaveFocus();
    await waitFor(() => expect(fake.tabs).toEqual({ paths: ["C:/a.txt"], active: 0 }));
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("starts with an empty document when no last tab can be opened", async () => {
    startAgain(["C:/gone.txt"], 0);
    expect(await screen.findByRole("status")).toBeInTheDocument();
    expect(tabs()).toEqual(["Untitled"]);
  });

  it("can close while a slow last tab is loading, and keeps it for next time", async () => {
    let finish = () => {};
    const { fake } = startAgain(["C:/slow.txt", "C:/a.txt"], 0, {
      prepare: (fake) => (finish = fake.openSlowly("C:/slow.txt", "slow")),
    });
    expect(await fake.closeWindow()).toBe(true);
    expect(fake.tabs.paths).toEqual(["C:/slow.txt", "C:/a.txt"]);
    type("typed early");
    finish();
    await waitFor(() => expect(tabs()).toEqual(["slow.txt", "a.txt", "Untitled ●"]));
    expect(shownText()).toBe("typed early");
  });
});

describe("the window", () => {
  it("has its own buttons", async () => {
    const { fake, user } = start();
    await user.click(screen.getByRole("button", { name: "Minimize" }));
    await user.click(screen.getByRole("button", { name: "Maximize" }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect([fake.minimized, fake.maximizeToggled, await fake.closed]).toEqual([1, 1, true]);
  });

  it("follows the theme of Windows until one is picked, which is remembered", async () => {
    const { fake, user } = start();
    const offers = async (name: string) => {
      await user.click(screen.getByRole("button", { name: "Menu" }));
      expect(screen.getByRole("menuitem", { name: /theme/ })).toHaveTextContent(name);
      await user.keyboard("{Escape}");
    };
    await offers("Dark theme");
    useWindowsTheme("dark");
    await offers("Light theme");
    expect(fake.rememberedTheme).toBeNull();
    await user.keyboard("{Control>}{Shift>}l{/Shift}{/Control}");
    expect(fake.rememberedTheme).toBe("light");
    await offers("Dark theme");
  });
});

describe("failures", () => {
  it("opens what it can and lists the files it cannot open", async () => {
    const app = start({ "C:/good.txt": "good" });
    app.fake.fail("C:/locked.txt", "The file is in use by another program.");
    app.fake.pickToOpen("C:/locked.txt", "C:/good.txt", "C:/gone.txt");
    await app.user.keyboard("{Control>}o{/Control}");
    const items = within(await question()).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "locked.txt: The file is in use by another program.",
      "gone.txt: The file no longer exists.",
    ]);
    await answer(app.user, "OK");
    expect(tabs()).toEqual(["good.txt"]);
  });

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
