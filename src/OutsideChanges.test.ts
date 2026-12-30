import { screen, waitFor } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import {
  activeTab,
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
  view,
} from "./test/app";

type App = ReturnType<typeof start>;

/** JazzPad also looks every 2 seconds, which would make the tests slow. */
const comeBack = () => window.dispatchEvent(new Event("focus"));

/** Long enough for a check to have finished. */
async function checked(app: App) {
  comeBack();
  await new Promise((resolve) => setTimeout(resolve, 20));
  return app;
}

describe("a file changed by another program", () => {
  it("reloads by itself without edits, and keeps the place", async () => {
    const app = await startWith("one\ntwo\nthree\n");
    select([3, 3]);
    app.fake.change(NOTE, "new\r\none\ntwo\nthree\nfour\n", { encoding: "utf-16le", bom: true });
    comeBack();
    await waitFor(() => expect(shownText()).toBe("new\none\ntwo\nthree\nfour\n"));
    const { head } = view().state.selection.main;
    expect(view().state.doc.lineAt(head).text).toBe("three");
    expect(tabs()).toEqual(["note.txt"]);
    expect(screen.getByRole("contentinfo")).toHaveTextContent("UTF-16 LE with BOM");
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Mixed (LF, CRLF)");
    await save(app);
    expect(app.fake.text(NOTE)).toBe("new\r\none\ntwo\nthree\nfour\n");
  });

  it("can be undone back to the text from before, with its line endings", async () => {
    const app = await startWith("a\r\nb\nc\n");
    app.fake.change(NOTE, "x\ny\n");
    comeBack();
    await waitFor(() => expect(shownText()).toBe("x\ny\n"));
    await app.user.keyboard("{Control>}z{/Control}");
    expect(tabs()).toEqual(["note.txt ●"]);
    await save(app);
    expect(app.fake.text(NOTE)).toBe("a\r\nb\nc\n");
  });

  it("reloads in a tab that is not on screen", async () => {
    const app = start({ "C:/a.txt": "a", "C:/b.txt": "b" });
    app.fake.arrive("C:/a.txt", "C:/b.txt");
    await waitFor(() => expect(tabs()).toHaveLength(2));
    app.fake.change("C:/a.txt", "changed");
    await checked(app);
    expect(activeTab()).toBe("b.txt");
    await app.user.click(screen.getByRole("tab", { name: "a.txt" }));
    expect(shownText()).toBe("changed");
  });

  it("asks when there are edits, and can load the new version", async () => {
    const app = await startWith("a");
    type("mine ");
    app.fake.change(NOTE, "theirs");
    comeBack();
    expect(await question()).toHaveTextContent("Load the new version of note.txt?");
    // A key that was meant for the text decides nothing.
    await app.user.keyboard("{Enter} ");
    await answer(app.user, "Load new version");
    await waitFor(() => expect(shownText()).toBe("theirs"));
    expect(tabs()).toEqual(["note.txt"]);
  });

  it("can keep my text, and then saves it without asking again", async () => {
    const app = await startWith("a");
    type("mine ");
    app.fake.change(NOTE, "theirs");
    comeBack();
    await answer(app.user, "Keep mine");
    await noQuestion();
    await checked(app);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    // Still not what is on disk, even without the edit.
    await app.user.keyboard("{Control>}z{/Control}");
    expect(shownText()).toBe("a");
    expect(tabs()).toEqual(["note.txt ●"]);
    await save(app);
    expect(app.fake.text(NOTE)).toBe("a");
    expect(tabs()).toEqual(["note.txt"]);
  });

  it("asks for a tab with edits only once it is on screen", async () => {
    const app = start({ "C:/a.txt": "a", "C:/b.txt": "b" });
    app.fake.arrive("C:/a.txt", "C:/b.txt");
    await waitFor(() => expect(tabs()).toHaveLength(2));
    type("mine ");
    await app.user.click(screen.getByRole("tab", { name: "a.txt" }));
    app.fake.change("C:/b.txt", "theirs");
    await checked(app);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await app.user.click(screen.getByRole("tab", { name: /b.txt/ }));
    expect(await question()).toHaveTextContent("Load the new version of b.txt?");
  });

  it("is not replaced by saving before the user agrees", async () => {
    const app = await startWith("a");
    type("mine ");
    app.fake.change(NOTE, "theirs");
    await app.user.keyboard("{Control>}s{/Control}");
    expect(await question()).toHaveTextContent("Replace the new version of note.txt?");
    await answer(app.user, "Cancel");
    expect(app.fake.text(NOTE)).toBe("theirs");
    await noQuestion();
    await app.user.keyboard("{Control>}s{/Control}");
    await answer(app.user, "Replace");
    await waitFor(() => expect(app.fake.text(NOTE)).toBe("mine a"));
    expect(tabs()).toEqual(["note.txt"]);
  });

  it("never takes its own saves for a change", async () => {
    const app = await startWith("a");
    for (const text of ["1", "2"]) {
      type(text);
      await save(app);
      type("more");
      await checked(app);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    }
    expect(shownText()).toBe("1more2morea");
  });

  it("keeps the text and says why when the file can no longer be opened", async () => {
    const app = await startWith("a");
    app.fake.change(NOTE, "\0");
    app.fake.fail(NOTE, "This is a binary file.");
    comeBack();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "note.txt was changed by another program and cannot be loaded again: This is a binary file.",
    );
    expect(shownText()).toBe("a");
    expect(tabs()).toEqual(["note.txt ●"]);
  });

  it("updates Diff mode", async () => {
    const app = start({ "C:/a.txt": "same\nleft\n", "C:/b.txt": "same\nright\n" });
    app.fake.arrive("C:/a.txt", "C:/b.txt");
    await waitFor(() => expect(tabs()).toHaveLength(2));
    await app.user.click(screen.getByRole("switch", { name: "Diff" }));
    await app.user.click(screen.getByRole("button", { name: /^a.txt/ }));
    await app.user.click(screen.getByRole("button", { name: /^b.txt/ }));
    expect(screen.getByRole("status")).toHaveTextContent("1 change.");
    app.fake.change("C:/a.txt", "same\nright\n");
    comeBack();
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("The text is the same."));
    expect(screen.getByRole("textbox", { name: "Left: a.txt" })).toHaveTextContent("sameright");
  });
});

describe("a file deleted by another program", () => {
  it("keeps its text, marked unsaved, and can be saved again", async () => {
    const app = await startWith("a");
    app.fake.remove(NOTE);
    comeBack();
    await waitFor(() => expect(tabs()).toEqual(["note.txt ●"]));
    expect(shownText()).toBe("a");
    expect(screen.getByRole("status")).toHaveTextContent("note.txt was deleted or moved");
    expect(editor()).toHaveFocus();
    await save(app);
    expect(app.fake.text(NOTE)).toBe("a");
    expect(tabs()).toEqual(["note.txt"]);
  });

  it("is as before when it comes back, or reloads if it is another", async () => {
    const app = await startWith("a");
    app.fake.remove(NOTE);
    await checked(app);
    expect(tabs()).toEqual(["note.txt ●"]);
    app.fake.change(NOTE, "a");
    await checked(app);
    await waitFor(() => expect(tabs()).toEqual(["note.txt"]));
    app.fake.remove(NOTE);
    await checked(app);
    app.fake.change(NOTE, "b");
    comeBack();
    await waitFor(() => expect(shownText()).toBe("b"));
    await waitFor(() => expect(tabs()).toEqual(["note.txt"]));
  });
});
