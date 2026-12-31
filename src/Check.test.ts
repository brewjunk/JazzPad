import { fireEvent, screen, waitFor, within } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import { editor, select, shownText, startWith, type, view } from "./test/app";

const button = () => screen.getByRole("button", { name: "Check syntax" });
const verdict = () => button().title;
const NOT_CHECKED = "Look for mistakes in the syntax (F7)";
const panel = () => within(screen.getByRole("region", { name: "Problems" }));
const line = () => view().state.doc.lineAt(view().state.selection.main.head).number;
const marks = () => [...editor().querySelectorAll(".cm-lintRange-error")].map((mark) => mark.textContent);

const BROKEN = '{\n  "a": 1,\n  "b": tru,\n  "c": [1 2]\n}\n';

describe("Check", () => {
  it("marks and lists the problems, which can be gone to", async () => {
    const { user } = await startWith(BROKEN, "C:/a.json");
    await user.click(button());
    await waitFor(() => expect(verdict()).toBe("2 problems found"));
    expect(marks()).toEqual(["tru", "2"]);
    const items = panel().getAllByRole("listitem").map((item) => item.textContent?.replace(/\s+/g, " ").trim());
    expect(items).toEqual([
      "Line 3, column 8 This is not a value that JSON knows",
      "Line 4, column 11 A comma is missing before this",
    ]);
    await user.click(panel().getByRole("button", { name: /Line 4/ }));
    expect(line()).toBe(4);
    expect(editor()).toHaveFocus();
    await user.keyboard("{F8}");
    expect(line()).toBe(3);
    await user.keyboard("{Shift>}{F8}{/Shift}");
    expect(line()).toBe(4);
    expect(shownText()).toBe(BROKEN);
  });

  it("follows corrections, and shows when the text is clean", async () => {
    const { user } = await startWith(BROKEN, "C:/a.json");
    await user.keyboard("{F7}");
    await waitFor(() => expect(verdict()).toBe("2 problems found"));
    select([1, 2]);
    type("\n");
    await waitFor(() => expect(verdict()).toBe(NOT_CHECKED));
    expect(panel().getByText("The text has changed since.")).toBeInTheDocument();
    // The marks have moved down with the text.
    await user.click(panel().getByRole("button", { name: /Line 3/ }));
    expect(line()).toBe(4);
    select([4, 8], [4, 11]);
    type("true");
    select([5, 10]);
    type(",");
    await user.click(panel().getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(verdict()).toBe("No problems found"));
    expect(marks()).toEqual([]);
    type(" ");
    await waitFor(() => expect(verdict()).toBe(NOT_CHECKED));
    expect(screen.queryByRole("region", { name: "Problems" })).not.toBeInTheDocument();
  });

  it("asks Python, and says so if it is not there", async () => {
    const { fake, user } = await startWith("x = $\n", "C:/a.py");
    await user.click(button());
    await waitFor(() => expect(screen.getByText("Not checked")).toBeInTheDocument());
    await waitFor(() => expect(verdict()).toBe(NOT_CHECKED));
    fake.toolProblems = [{ from: 4, to: 5, message: "Invalid syntax" }];
    await user.click(button());
    await waitFor(() => expect(verdict()).toBe("1 problem found"));
    expect(marks()).toEqual(["$"]);
    await user.click(panel().getByRole("button", { name: "Close problems" }));
    expect(marks()).toEqual([]);
    expect(screen.queryByRole("region", { name: "Problems" })).not.toBeInTheDocument();
  });

  it("cannot be used for plain text, and starts over with another language", async () => {
    const { user } = await startWith("{", "C:/a.txt");
    expect(button()).toBeDisabled();
    const languages = screen.getByRole("combobox", { name: "Language" });
    await fireEvent.change(languages, { target: { value: "JSON" } });
    await user.click(button());
    await waitFor(() => expect(verdict()).toBe("1 problem found"));
    await fireEvent.change(languages, { target: { value: "YAML" } });
    await waitFor(() => expect(verdict()).toBe(NOT_CHECKED));
  });
});

describe("Tidy up", () => {
  const tidy = "{Alt>}{Shift>}f{/Shift}{/Alt}";

  it("indents JSON anew in one step of undo, and keeps the line endings", async () => {
    const app = await startWith('{"a":[1],\r\n"b":2}', "C:/a.json");
    await app.user.keyboard(tidy);
    const expected = '{\n    "a": [\n        1\n    ],\n    "b": 2\n}';
    await waitFor(() => expect(shownText()).toBe(expected));
    await app.user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(app.fake.text("C:/a.json")).toBe(expected.replaceAll("\n", "\r\n")));
    await app.user.keyboard("{Control>}z{/Control}");
    expect(shownText()).toBe('{"a":[1],\n"b":2}');
  });

  it("leaves broken JSON alone and shows what is wrong", async () => {
    const { user } = await startWith('{"a":1,}', "C:/a.json");
    await user.keyboard(tidy);
    await waitFor(() => expect(verdict()).toBe("1 problem found"));
    expect(shownText()).toBe('{"a":1,}');
  });
});
