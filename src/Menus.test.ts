import { screen, waitFor, within } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import { version } from "../src-tauri/tauri.conf.json";
import { activeTab, answer, editor, noQuestion, question, shownText, start, tabs, type } from "./test/app";

const FILES = { "C:/a.txt": "a", "C:/b.txt": "b" };

async function startWithTabs() {
  const app = start(FILES);
  app.fake.arrive(...Object.keys(FILES));
  await waitFor(() => expect(tabs()).toEqual(["a.txt", "b.txt"]));
  return app;
}

describe("the menus", () => {
  it("switch by pointing or with the arrow keys once one is open", async () => {
    const { user } = start();
    const menu = (name: string) => screen.queryByRole("menu", { name });
    await user.hover(screen.getByRole("button", { name: "Edit" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "File" }));
    await user.hover(screen.getByRole("button", { name: "Edit" }));
    expect(menu("Edit")).toBeInTheDocument();
    expect(menu("File")).not.toBeInTheDocument();
    // The click after pointing keeps it open, and the next one closes it.
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(menu("Edit")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(menu("Edit")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(screen.getByRole("menuitem", { name: /^New/ })).toHaveFocus());
    await user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(screen.getByRole("menuitem", { name: /^Quick guide/ })).toHaveFocus());
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(editor()).toHaveFocus();
  });
});

describe("closing all tabs", () => {
  it("leaves one empty tab", async () => {
    const { user } = await startWithTabs();
    await user.keyboard("{Control>}{Shift>}w{/Shift}{/Control}");
    await waitFor(() => expect(tabs()).toEqual(["Untitled"]));
    expect(shownText()).toBe("");
  });

  it("asks once about unsaved files, and can be cancelled", async () => {
    const { fake, user } = await startWithTabs();
    type("new ");
    const closeAll = async () => {
      await user.click(screen.getByRole("button", { name: "File" }));
      await user.click(screen.getByRole("menuitem", { name: /Close all tabs/ }));
    };
    await closeAll();
    expect(await question()).toHaveTextContent("C:/b.txt");
    await answer(user, "Cancel");
    await noQuestion();
    expect(tabs()).toEqual(["a.txt", "b.txt ●"]);
    await closeAll();
    await answer(user, "Save all");
    await waitFor(() => expect(tabs()).toEqual(["Untitled"]));
    expect(fake.text("C:/b.txt")).toBe("new b");
  });
});

describe("Close JazzPad", () => {
  const choose = async (user: ReturnType<typeof start>["user"]) => {
    await user.click(screen.getByRole("button", { name: "File" }));
    await user.click(screen.getByRole("menuitem", { name: /Close JazzPad/ }));
  };

  it("asks first", async () => {
    const { fake, user } = await startWithTabs();
    await choose(user);
    expect(await question()).toHaveTextContent("Close JazzPad?");
    await user.keyboard("{Escape}");
    await noQuestion();
    expect(fake.closed).toBeUndefined();
    await user.keyboard("{Control>}q{/Control}");
    await answer(user, "Close JazzPad");
    await waitFor(() => expect(fake.closed).toBeDefined());
    expect(await fake.closed).toBe(true);
  });

  it("asks only about the unsaved files if there are any", async () => {
    const { fake, user } = await startWithTabs();
    type("new ");
    await choose(user);
    expect(await question()).toHaveTextContent("Save your changes before closing?");
    await answer(user, "Don't save");
    expect(await fake.closed).toBe(true);
    await noQuestion();
  });
});

describe("Help", () => {
  it("shows every command with its shortcut, and keeps keys away from the text", async () => {
    const { user } = await startWithTabs();
    await user.keyboard("{F1}");
    const guide = within(screen.getByRole("dialog", { name: "Quick guide" }));
    expect(guide.getAllByRole("term").map((term) => term.textContent)).toEqual(
      expect.arrayContaining(["New", "Close all tabs", "Replace…", "Diff…", "About JazzPad"]),
    );
    expect(guide.getByText("Ctrl+Shift+W")).toBeInTheDocument();
    await user.keyboard("{Control>}w{/Control}");
    expect(tabs()).toHaveLength(2);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(editor()).toHaveFocus();
    expect(activeTab()).toBe("b.txt");
  });

  it("tells the version and links to GitHub", async () => {
    const { fake, user } = start();
    await user.click(screen.getByRole("button", { name: "Help" }));
    await user.click(screen.getByRole("menuitem", { name: /About JazzPad/ }));
    const about = within(screen.getByRole("dialog", { name: "About JazzPad" }));
    expect(about.getByText(`Version ${version}`)).toBeInTheDocument();
    await user.click(about.getByRole("button", { name: "Report a bug" }));
    await user.click(about.getByRole("button", { name: "GitHub" }));
    await waitFor(() => expect(fake.webPages).toEqual(["issues", "repository"]));
    await user.click(about.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
