import { cleanup, render, screen, waitFor, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App.svelte";
import { answer, NOTE, question, save, shownText, start, startWith, tabs, type } from "./test/app";
import { createFakeIpc } from "./test/fakeIpc";

type Running = ReturnType<typeof start>;

const copied = ({ fake }: Running) => [...fake.copies.values()].map(({ text }) => text).sort();

/** Copies are made after a pause of a second. */
const hasCopies = (app: Running, ...texts: string[]) =>
  waitFor(() => expect(copied(app)).toEqual(texts), { timeout: 5000 });

/** Ends JazzPad without closing it, and starts it again with the same disk. */
function crash({ fake }: Running, whileOff: (fake: Running["fake"]) => void = () => {}): Running {
  cleanup();
  const next = createFakeIpc();
  for (const path of ["C:/a.txt", "C:/b.txt", NOTE]) {
    const [text, format] = [fake.text(path), fake.format(path)];
    if (text !== undefined) next.change(path, text, format);
  }
  next.tabs = fake.tabs;
  for (const [id, copy] of fake.copies) next.copies.set(id, copy);
  whileOff(next);
  render(App, { props: { ipc: next.ipc } });
  return { fake: next, user: userEvent.setup() };
}

describe("copies of unsaved text", () => {
  it("are made after a pause, also of files that were never saved", async () => {
    const app = await startWith("a\r\nb\n");
    type("x");
    await app.user.keyboard("{Control>}n{/Control}");
    type("new");
    expect(copied(app)).toEqual([]);
    await hasCopies(app, "new", "xa\r\nb\n");
    expect(app.fake.text(NOTE)).toBe("a\r\nb\n");
  });

  it("go once the text is saved, undone or given up", async () => {
    const app = await startWith("a");
    type("x");
    await hasCopies(app, "xa");
    await save(app);
    await hasCopies(app);
    type("y");
    await hasCopies(app, "xya");
    await app.user.keyboard("{Control>}z{/Control}");
    await hasCopies(app);
    type("z");
    await hasCopies(app, "xza");
    await app.user.keyboard("{Control>}w{/Control}");
    await answer(app.user, "Don't save");
    await hasCopies(app);
  });

  it("go when the window closes, also without saving", async () => {
    const app = await startWith("a");
    type("x");
    await hasCopies(app, "xa");
    const closed = app.fake.closeWindow();
    await answer(app.user, "Don't save");
    expect(await closed).toBe(true);
    expect(copied(app)).toEqual([]);
  });
});

describe("after a crash", () => {
  async function startWithUnsavedTabs() {
    const app = start({ "C:/a.txt": "a\r\n", "C:/b.txt": "b" });
    app.fake.arrive("C:/a.txt", "C:/b.txt");
    await waitFor(() => expect(tabs()).toEqual(["a.txt", "b.txt"]));
    type("1");
    await app.user.click(screen.getByRole("tab", { name: "a.txt" }));
    type("2\n");
    await app.user.keyboard("{Control>}n{/Control}");
    type("3");
    await hasCopies(app, "1b", "2\r\na\r\n", "3");
    return app;
  }

  it("offers the text of several tabs, without changing any file", async () => {
    const app = crash(await startWithUnsavedTabs());
    const items = within(await question()).getAllByRole("listitem");
    expect(items.map((item) => item.textContent).sort()).toEqual([
      "A file that was never saved",
      "C:/a.txt",
      "C:/b.txt",
    ]);
    await answer(app.user, "Recover");
    await waitFor(() => expect(tabs()).toEqual(["a.txt ●", "b.txt ●", "Untitled ●"]));
    expect(app.fake.saves).toBe(0);
    await app.user.click(screen.getByRole("tab", { name: /a.txt/ }));
    expect(shownText()).toBe("2\na\n");
    await app.user.click(screen.getByRole("tab", { name: /b.txt/ }));
    expect(shownText()).toBe("1b");
    await app.user.click(screen.getByRole("tab", { name: /Untitled/ }));
    expect(shownText()).toBe("3");
    // They survive another crash, and there is only one of each.
    await waitFor(() => expect(copied(app)).toEqual(["1b", "2\r\na\r\n", "3"]));

    await app.user.click(screen.getByRole("tab", { name: /a.txt/ }));
    await save(app);
    expect(app.fake.text("C:/a.txt")).toBe("2\r\na\r\n");
    await hasCopies(app, "1b", "3");
  });

  it("can discard it all", async () => {
    const app = crash(await startWithUnsavedTabs());
    await answer(app.user, "Discard");
    await waitFor(() => expect(copied(app)).toEqual([]));
    expect(tabs()).toEqual(["a.txt", "b.txt"]);
  });

  it("recovers the text of a file that is gone", async () => {
    const app = crash(await startWithUnsavedTabs(), (fake) => fake.remove("C:/b.txt"));
    await answer(app.user, "Recover");
    await waitFor(() => expect(tabs()).toHaveLength(3));
    await app.user.click(screen.getByRole("tab", { name: /b.txt/ }));
    expect(shownText()).toBe("1b");
    await save(app);
    expect(app.fake.text("C:/b.txt")).toBe("1b");
  });

  it("asks which version to keep if the file has changed since", async () => {
    const before = await startWith("a");
    type("mine ");
    await hasCopies(before, "mine a");
    const app = crash(before, (fake) => fake.change(NOTE, "theirs"));
    await answer(app.user, "Recover");
    await waitFor(async () => expect(await question()).toHaveTextContent("Load the new version"));
    expect(shownText()).toBe("mine a");
    await answer(app.user, "Keep mine");
    await save(app);
    expect(app.fake.text(NOTE)).toBe("mine a");
  });

  it("starts in spite of damaged copies, and says where they are", async () => {
    const fake = createFakeIpc({ "C:/a.txt": "a" });
    fake.tabs = { paths: ["C:/a.txt"], active: 0 };
    fake.damaged.push("C:/data/x.damaged");
    render(App, { props: { ipc: fake.ipc } });
    expect(await screen.findByRole("status")).toHaveTextContent("C:/data/x.damaged");
    expect(tabs()).toEqual(["a.txt"]);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
