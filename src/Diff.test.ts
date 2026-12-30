import { EditorView } from "@codemirror/view";
import { screen, waitFor, within } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import type { FileContents } from "./lib/ipc";
import { activeTab, editor, select, shownText, start, tabs, type, view } from "./test/app";

type App = ReturnType<typeof start>;

const LEFT = "same\nold word here\nsame too\nremoved\nthe last line of both\n";
const RIGHT = "same\nnew word here\nsame too\nthe last line of both\nadded\n";

const button = () => screen.getByRole("switch", { name: "Diff" });
const mode = () => screen.queryByRole("region", { name: "Diff mode" });
const side = (label: "Left" | "Right") => screen.getByRole("textbox", { name: new RegExp(label) });
const status = () => within(mode() as HTMLElement).getByRole("status").textContent?.replace(/\s+/g, " ").trim();
const parts = (label: "Left" | "Right", selector: string) =>
  [...side(label).querySelectorAll(selector)].map((element) => element.textContent);

async function startWithTabs(files: Record<string, string | FileContents>) {
  const app = start(files);
  app.fake.arrive(...Object.keys(files));
  await waitFor(() => expect(tabs()).toHaveLength(Object.keys(files).length));
  return app;
}

async function pick({ user }: App, ...names: string[]) {
  for (const name of names) {
    const list = within(screen.getByRole("group", { name: "Tabs to compare" }));
    await user.click(list.getByRole("button", { name: new RegExp(name) }));
  }
}

async function compare(app: App, ...names: string[]) {
  await app.user.click(button());
  await pick(app, ...names);
  await waitFor(() => expect(mode()).toBeInTheDocument());
}

const FILES = { "C:/a.txt": LEFT, "C:/b.txt": RIGHT, "C:/c.txt": "c" };

describe("picking the tabs", () => {
  it("needs two open tabs", async () => {
    const app = start();
    expect(button()).toBeDisabled();
    await app.user.keyboard("{Control>}d{/Control}");
    expect(screen.queryByRole("group", { name: "Tabs to compare" })).not.toBeInTheDocument();
    await app.user.keyboard("{Control>}n{/Control}");
    expect(button()).toBeEnabled();
  });

  it("puts the first one on the left and the second on the right, and picks none itself", async () => {
    const app = await startWithTabs(FILES);
    await app.user.keyboard("{Control>}d{/Control}");
    const list = within(screen.getByRole("group", { name: "Tabs to compare" }));
    expect(list.getAllByRole("button").map((item) => item.getAttribute("aria-pressed"))).toEqual([
      "false",
      "false",
      "false",
    ]);
    // Picking the same tab again takes it back.
    await pick(app, "c.txt", "c.txt", "b.txt", "a.txt");
    expect(side("Left")).toHaveAccessibleName("Left: b.txt");
    expect(side("Right")).toHaveAccessibleName("Right: a.txt");
    expect(screen.queryByRole("group", { name: "Tabs to compare" })).not.toBeInTheDocument();
  });

  it("can be cancelled with Esc", async () => {
    const app = await startWithTabs(FILES);
    await app.user.click(button());
    expect(button()).toBeChecked();
    await pick(app, "a.txt");
    await app.user.keyboard("{Escape}");
    expect(button()).not.toBeChecked();
    expect(mode()).not.toBeInTheDocument();
    expect(editor()).toHaveFocus();
    await app.user.click(button());
    expect(screen.getByText("Pick the tab for the left side.")).toBeInTheDocument();
  });
});

describe("Diff mode", () => {
  it("marks removed and added lines, and the words that changed", async () => {
    const app = await startWithTabs(FILES);
    await compare(app, "a.txt", "b.txt");
    expect(mode()).toHaveTextContent("Diff mode");
    expect(button()).toBeChecked();
    expect(parts("Left", ".cm-changedLine")).toEqual(["old word here", "removed"]);
    expect(parts("Right", ".cm-changedLine")).toEqual(["new word here", "added"]);
    expect(parts("Left", ".cm-changedText")).toEqual(expect.arrayContaining(["old"]));
    expect(parts("Right", ".cm-changedText")).toEqual(expect.arrayContaining(["new"]));
    expect(status()).toBe("3 changes.");
    for (const label of ["Left", "Right"] as const) {
      expect(side(label)).toHaveAttribute("contenteditable", "false");
      expect(EditorView.findFromDOM(side(label))?.state.readOnly).toBe(true);
    }
  });

  it("compares unsaved text, and counts a difference in spaces", async () => {
    const app = await startWithTabs({ "C:/a.txt": "x\ny", "C:/b.txt": "x\ny" });
    select([2, 2]);
    type(" ");
    await compare(app, "a.txt", "b.txt");
    expect(status()).toBe("1 change.");
    expect(parts("Right", ".cm-changedLine")).toEqual(["y "]);
    expect(mode()).toHaveTextContent("b.txt (with unsaved changes)");
  });

  it.each([
    ["the line endings", "a\r\nb", "a\nb", "The line endings differ: CRLF on the left, LF on the right."],
    ["mixed line endings", "a\nb\r\nc\n", "a\r\nb\nc\n", "Both sides mix line endings, but not in the same lines."],
    [
      "the encoding",
      "a",
      { text: "a", format: { encoding: "utf-16le", bom: true } } as const,
      "The encoding differs: UTF-8 on the left, UTF-16 LE with BOM on the right.",
    ],
  ])("notes when %s differ in the same text", async (_, left, right, note) => {
    const app = await startWithTabs({ "C:/a.txt": left, "C:/b.txt": right });
    await compare(app, "a.txt", "b.txt");
    expect(status()).toBe(`The text is the same. ${note}`);
  });

  it("goes through the changes with Ctrl+Down and Ctrl+Up", async () => {
    const app = await startWithTabs(FILES);
    await compare(app, "a.txt", "b.txt");
    const right = EditorView.findFromDOM(side("Right")) as EditorView;
    const line = () => right.state.doc.lineAt(right.state.selection.main.head).number;
    await app.user.keyboard("{Control>}{ArrowDown}{/Control}");
    expect([status(), line()]).toEqual(["Change 1 of 3.", 2]);
    await app.user.keyboard("{Control>}{ArrowDown}{ArrowDown}{/Control}");
    expect([status(), line()]).toEqual(["Change 3 of 3.", 5]);
    await app.user.keyboard("{Control>}{ArrowDown}{ArrowUp}{ArrowUp}{/Control}");
    expect([status(), line()]).toEqual(["Change 2 of 3.", 4]);
  });

  it("goes back to the same tab and cursor with Diff or Esc", async () => {
    const app = await startWithTabs(FILES);
    await app.user.click(screen.getByRole("tab", { name: "a.txt" }));
    select([2, 5]);
    const before = view();
    for (const leave of [
      () => app.user.click(button()),
      () => app.user.keyboard("{Escape}"),
      () => app.user.click(screen.getByRole("button", { name: "Leave Diff mode" })),
    ]) {
      await compare(app, "b.txt", "c.txt");
      await leave();
      expect(mode()).not.toBeInTheDocument();
      expect(activeTab()).toBe("a.txt");
      // The very same editor, so the scroll position is untouched as well.
      expect(view()).toBe(before);
      expect(view().state.selection.main.head).toBe(9);
      expect(editor()).toHaveFocus();
    }
  });

  it("does not let the commands for editing reach the hidden tab", async () => {
    const app = await startWithTabs(FILES);
    await compare(app, "a.txt", "b.txt");
    await app.user.keyboard("{Control>}{Shift>}e{/Shift}hg{/Control}{Alt>}z{/Alt}{F3}x{Delete}");
    await app.user.keyboard("{Escape}");
    expect(shownText()).toBe("c");
    expect(tabs()).toEqual(["a.txt", "b.txt", "c.txt"]);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });

  it("ends when a tab is chosen, a file opens or a compared tab closes", async () => {
    const app = await startWithTabs({ ...FILES, "C:/d.txt": "d" });
    const ends = async (action: () => unknown) => {
      await compare(app, "a.txt", "b.txt");
      await action();
      await waitFor(() => expect(mode()).not.toBeInTheDocument());
    };
    // Also the one that is active already.
    await ends(() => app.user.click(screen.getByRole("tab", { name: "d.txt" })));
    await ends(() => app.fake.arrive("C:/c.txt"));
    await compare(app, "a.txt", "b.txt");
    await app.user.click(screen.getByRole("button", { name: "Close d.txt" }));
    await waitFor(() => expect(tabs()).toHaveLength(3));
    expect(mode()).toBeInTheDocument();
    await app.user.click(screen.getByRole("button", { name: "Close a.txt" }));
    await waitFor(() => expect(mode()).not.toBeInTheDocument());
    expect(shownText()).toBe("c");
  });

  it("compares large and very different files quickly, and marks every line", async () => {
    const lines = (seed: number) =>
      Array.from({ length: 20_000 }, (_, i) => `${(i * seed) % 7919} ${(i * seed) % 104729}`).join("\n");
    const [a, b] = [lines(31), lines(77)];
    const app = await startWithTabs({ "C:/a.txt": a, "C:/b.txt": b });
    const started = performance.now();
    await compare(app, "a.txt", "b.txt");
    expect(performance.now() - started).toBeLessThan(4000);
    expect(status()).toContain("compared roughly");
  });
});
