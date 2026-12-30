import { screen, waitFor, within } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import {
  activeTab,
  answer,
  editor,
  noQuestion,
  NOTE,
  question,
  select,
  shownText,
  start,
  startWith,
  tabs,
  type,
  view,
} from "./test/app";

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
