import { screen, waitFor } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import { editor, NOTE, save, select, shownText, start, startWith, tabs, view } from "./test/app";

type App = ReturnType<typeof start>;

const field = () => screen.getByRole("textbox", { name: "Find" });
const replacement = () => screen.getByRole("textbox", { name: "Replace with" });
const count = () => screen.queryByRole("status")?.textContent?.trim() ?? "";
const press = ({ user }: App, name: string) => user.click(screen.getByRole("button", { name }));
const marked = () =>
  [...editor().querySelectorAll(".cm-searchMatch")].map((element) => element.textContent);
const selected = () => {
  const { from, to } = view().state.selection.main;
  return [from, to];
};

async function find(app: App, text: string) {
  await app.user.keyboard("{Control>}f{/Control}");
  await app.user.click(field());
  await app.user.paste(text);
}

describe("finding", () => {
  it("marks the matches, and goes through them both ways and round", async () => {
    const app = await startWith("one two One\ntwo one");
    await find(app, "one");
    expect(marked()).toEqual(["one", "One", "one"]);
    expect(count()).toBe("1 of 3");
    expect(selected()).toEqual([0, 3]);
    await app.user.keyboard("{Enter}");
    expect(selected()).toEqual([8, 11]);
    await app.user.keyboard("{Enter}{Enter}");
    expect(count()).toBe("1 of 3");
    await app.user.keyboard("{Shift>}{Enter}{/Shift}");
    expect(count()).toBe("3 of 3");
    await press(app, "Previous match");
    await press(app, "Previous match");
    await press(app, "Next match");
    expect(count()).toBe("2 of 3");
    expect(field()).toHaveValue("one");
  });

  it("closes with Esc from the bar and from the text, and F3 still works", async () => {
    const app = await startWith("a b a");
    await find(app, "a");
    await app.user.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: "Find and replace" })).not.toBeInTheDocument();
    expect(marked()).toEqual([]);
    expect(editor()).toHaveFocus();
    await app.user.keyboard("{F3}");
    expect(selected()).toEqual([4, 5]);
    await app.user.keyboard("{Shift>}{F3}{/Shift}");
    expect(selected()).toEqual([0, 1]);

    await app.user.keyboard("{Control>}f{/Control}");
    editor().focus();
    await app.user.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: "Find and replace" })).not.toBeInTheDocument();
  });

  it("starts with the selected text", async () => {
    const app = await startWith("one two two");
    select([1, 5], [1, 8]);
    await app.user.keyboard("{Control>}f{/Control}");
    expect(field()).toHaveValue("two");
    expect(field()).toHaveFocus();
    expect(count()).toBe("1 of 2");
  });

  it("can match case, whole words and regular expressions", async () => {
    const app = await startWith("cat Cat cats c.t");
    await find(app, "cat");
    expect(marked()).toEqual(["cat", "Cat", "cat"]);
    await press(app, "Match case");
    expect(marked()).toEqual(["cat", "cat"]);
    await press(app, "Whole word");
    expect(marked()).toEqual(["cat"]);
    await press(app, "Whole word");
    await press(app, "Match case");
    await app.user.clear(field());
    await app.user.type(field(), "c.t");
    expect(marked()).toEqual(["c.t"]);
    await press(app, "Regular expression");
    expect(marked()).toEqual(["cat", "Cat", "cat", "c.t"]);
  });

  it("says when a regular expression is not valid", async () => {
    const app = await startWith("a(b");
    await find(app, "(");
    expect(count()).toBe("1 of 1");
    await press(app, "Regular expression");
    expect(count()).toBe("This is not a valid regular expression.");
    expect(field()).toBeInvalid();
    expect(screen.getByRole("button", { name: "Next match" })).toBeDisabled();
    await app.user.keyboard("{F3}");
    expect(shownText()).toBe("a(b");
  });

  it("takes backslashes literally outside a regular expression", async () => {
    const app = await startWith("C:\\new\nnew");
    await find(app, "\\new");
    expect(marked()).toEqual(["\\new"]);
    await app.user.clear(field());
    await app.user.paste("^$.*+?()[]{}|/");
    expect(count()).toBe("No matches");
    expect(field()).toBeValid();
  });

  it("follows me to another tab", async () => {
    const app = start({ "C:/a.txt": "x", "C:/b.txt": "x x" });
    app.fake.arrive("C:/a.txt", "C:/b.txt");
    await waitFor(() => expect(tabs()).toEqual(["a.txt", "b.txt"]));
    await find(app, "x");
    expect(marked()).toHaveLength(2);
    await app.user.click(screen.getByRole("tab", { name: "a.txt" }));
    expect(marked()).toHaveLength(1);
    await app.user.keyboard("{Escape}");
    await app.user.click(screen.getByRole("tab", { name: "b.txt" }));
    expect(marked()).toEqual([]);
  });
});

describe("replacing", () => {
  async function startReplacing(text: string, what: string, by: string, regexp = false) {
    const app = await startWith(text);
    await app.user.keyboard("{Control>}h{/Control}");
    if (regexp) await press(app, "Regular expression");
    await app.user.click(field());
    await app.user.paste(what);
    await app.user.click(replacement());
    await app.user.paste(by);
    return app;
  }

  it("replaces one at a time", async () => {
    const app = await startReplacing("a b a b", "a", "xx");
    await press(app, "Replace");
    expect(shownText()).toBe("xx b a b");
    await app.user.click(replacement());
    await app.user.keyboard("{Enter}");
    expect(shownText()).toBe("xx b xx b");
    expect(count()).toBe("No matches");
  });

  it("replaces all in a single undo step", async () => {
    const app = await startReplacing("a b a b", "a", "xx");
    await press(app, "Replace all");
    expect(shownText()).toBe("xx b xx b");
    editor().focus();
    await app.user.keyboard("{Control>}z{/Control}");
    expect(shownText()).toBe("a b a b");
  });

  it("keeps the endings of other lines, and gives new lines the most common one", async () => {
    const original = "a,b\na,c\r\nd\ne\r";
    const app = await startReplacing(original, "(\\w),", "$1\\n", true);
    await press(app, "Replace all");
    await save(app);
    expect(app.fake.text(NOTE)).toBe("a\nb\na\nc\r\nd\ne\r");
    editor().focus();
    await app.user.keyboard("{Control>}z{/Control}");
    await save(app);
    expect(app.fake.text(NOTE)).toBe(original);
  });

  it("can replace line breaks, and undo brings each one back as it was", async () => {
    const original = "a\nb\r\nc\n";
    const app = await startReplacing(original, "\\n", ";", true);
    await press(app, "Replace all");
    await save(app);
    expect(app.fake.text(NOTE)).toBe("a;b;c;");
    editor().focus();
    await app.user.keyboard("{Control>}z{/Control}");
    await save(app);
    expect(app.fake.text(NOTE)).toBe(original);
  });

  it("puts the replacement in literally outside a regular expression", async () => {
    const app = await startReplacing("a", "a", "$1\\n");
    await press(app, "Replace all");
    expect(shownText()).toBe("$1\\n");
  });
});
