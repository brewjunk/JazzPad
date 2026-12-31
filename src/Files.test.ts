import { screen, waitFor, within } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import { NEW_FILE_FORMAT } from "./lib/ipc";
import {
  answer,
  editor,
  noQuestion,
  NOTE,
  question,
  save,
  select,
  shownText,
  start,
  startWith,
  tabs,
  type,
} from "./test/app";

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

  it("asks for the name and type of an empty file that Explorer created, which then goes by that name", async () => {
    const app = await startWith("", "C:/Files/Untitled (2)");
    type("print(1)");
    app.fake.pickToSave(null);
    await app.user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(app.fake.suggestedPaths).toEqual(["C:/Files/Untitled (2)"]));
    expect(app.fake.suggestedType).toBe("Text");
    expect(app.fake.text("C:/Files/Untitled (2)")).toBe("");
    app.fake.pickToSave("C:/Files/job.py");
    await save(app);
    await waitFor(() => expect(app.fake.title).toBe("job.py - JazzPad"));
    expect(app.fake.text("C:/Files/job.py")).toBe("print(1)");
    await waitFor(() => expect(app.fake.text("C:/Files/Untitled (2)")).toBeUndefined());
    type("x");
    await save(app);
    expect(app.fake.suggestedPaths).toHaveLength(2);
  });

  it("saves a file called Untitled that has text like any other", async () => {
    const app = await startWith("a", "C:/Files/Untitled");
    type("b");
    await save(app);
    expect(app.fake.text("C:/Files/Untitled")).toBe("ba");
    expect(app.fake.suggestedPaths).toEqual([]);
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
    const itemsOf = async (menu: string) => {
      await app.user.click(screen.getByRole("button", { name: menu }));
      const items = within(screen.getByRole("menu", { name: menu })).getAllByRole("menuitem");
      return items.map((item) => item.textContent?.trim());
    };
    expect(await itemsOf("Edit")).toEqual([
      "Find… Ctrl+F",
      "Find next F3",
      "Find previous Shift+F3",
      "Replace… Ctrl+H",
      "Go to line… Ctrl+G",
      "Language… Ctrl+M",
      "Switch line endings to LF Ctrl+Shift+E",
      "Check syntax F7",
      "Next problem F8",
      "Previous problem Shift+F8",
      "Tidy up JSON Alt+Shift+F",
    ]);
    expect(await itemsOf("View")).toEqual([
      "Next tab Ctrl+Tab",
      "Previous tab Ctrl+Shift+Tab",
      "Diff… Ctrl+D",
      "Next change Ctrl+Down",
      "Previous change Ctrl+Up",
      "Zoom in Ctrl++",
      "Zoom out Ctrl+-",
      "Reset zoom Ctrl+0",
      "Turn word wrap off Alt+Z",
      "Dark theme Ctrl+Shift+L",
    ]);
    expect(await itemsOf("Help")).toEqual([
      "Quick guide F1",
      "Make default… Ctrl+Shift+D",
      "About JazzPad Shift+F1",
    ]);
    expect(await itemsOf("File")).toEqual([
      "New Ctrl+N",
      "Open… Ctrl+O",
      "Save Ctrl+S",
      "Save as… Ctrl+Shift+S",
      "Close tab Ctrl+W",
      "Close all tabs Ctrl+Shift+W",
      "Close JazzPad… Ctrl+Q",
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

  it("says so when a file takes long to open, and can close meanwhile", async () => {
    const app = start();
    const finishOpening = app.fake.openSlowly("C:/Files/slow.txt", "slow");
    app.fake.arrive("C:/Files/slow.txt");
    const status = await screen.findByRole("status", {}, { timeout: 3000 });
    expect(status).toHaveTextContent("Opening slow.txt…");
    expect(await app.fake.closeWindow()).toBe(true);
    finishOpening();
    await waitFor(() => expect(tabs()).toEqual(["slow.txt"]));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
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

  it("counts line endings that swapped places as an unsaved change", async () => {
    const app = await startWith("x\nx\r\nx\n");
    // The first line goes away, and comes back after the second one.
    select([1, 1], [2, 1]);
    await app.user.keyboard("{Delete}");
    select([2, 1]);
    type("x\n");
    expect(shownText()).toBe("x\nx\nx\n");
    await waitFor(() => expect(app.fake.title).toBe("● note.txt - JazzPad"));
    await save(app);
    expect(app.fake.text(NOTE)).toBe("x\r\nx\nx\n");
  });

  it("counts a changed line ending as an unsaved change", async () => {
    const app = await startWith("a\nb\r\nc\n");
    select([2, 2], [3, 1]);
    type("\n");
    expect(shownText()).toBe("a\nb\nc\n");
    await waitFor(() => expect(app.fake.title).toBe("● note.txt - JazzPad"));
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
