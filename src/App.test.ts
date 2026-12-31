import { render, screen, waitFor } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App.svelte";
import { activeTab, answer, editor, noQuestion, question, shownText, start, tabs, type } from "./test/app";
import { createFakeIpc } from "./test/fakeIpc";
import { useWindowsTheme } from "./test/theme";

describe("starting", () => {
  it("starts with an empty document, ready to type", async () => {
    const { fake } = start();
    expect(shownText()).toBe("");
    expect(editor()).toHaveFocus();
    await waitFor(() => expect(fake.title).toBe("Untitled - JazzPad"));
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
  it("becomes the default app, and offers Windows settings only for what is left", async () => {
    const { fake, user } = start();
    const makeDefault = async () => {
      await user.click(screen.getByRole("button", { name: "Help" }));
      await user.click(screen.getByRole("menuitem", { name: /Make default/ }));
    };
    await makeDefault();
    expect(await question()).toHaveTextContent("It opens all 39 of its file types.");
    await answer(user, "OK");
    await noQuestion();
    expect(fake.defaultAppsOpened).toBe(0);
    fake.protectedTypes.push(".csv", ".txt");
    await makeDefault();
    expect(await question()).toHaveTextContent("JazzPad opens 37 of its 39 file types");
    expect(await question()).toHaveTextContent(".csv .txt");
    await answer(user, "Open settings");
    await waitFor(() => expect(fake.defaultAppsOpened).toBe(1));
  });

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
      await user.click(screen.getByRole("button", { name: "View" }));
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
