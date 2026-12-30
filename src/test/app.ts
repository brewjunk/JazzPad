import { EditorView } from "@codemirror/view";
import { render, screen, waitFor, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import App from "../App.svelte";
import type { FileContents } from "../lib/ipc";
import { createFakeIpc } from "./fakeIpc";

export const NOTE = "C:/Files/note.txt";

export function start(files: Record<string, string | FileContents> = {}) {
  const fake = createFakeIpc(files);
  render(App, { props: { ipc: fake.ipc } });
  return { fake, user: userEvent.setup() };
}

export async function startWith(text: string | FileContents, path = NOTE) {
  const app = start({ [path]: text });
  app.fake.pickToOpen(path);
  await app.user.keyboard("{Control>}o{/Control}");
  await waitFor(() => expect(app.fake.title).toBe(`${path.split("/").pop()} - JazzPad`));
  return app;
}

export const editor = () => screen.getByRole("textbox", { name: "Text editor" });

export function view() {
  const found = EditorView.findFromDOM(editor());
  if (!found) throw new Error("The editor is not on screen");
  return found;
}

/** Selects from the start of `from` to the start of `to`, counting lines and columns from 1. */
export function select(from: [number, number], to = from) {
  const { doc } = view().state;
  const at = ([line, column]: [number, number]) => doc.line(line).from + column - 1;
  view().dispatch({ selection: { anchor: at(from), head: at(to) } });
}

/** jsdom cannot type into or paste into CodeMirror, so this puts the text in as typing would. */
export function type(text: string) {
  const { state } = view();
  view().dispatch(state.replaceSelection(state.toText(text)), { userEvent: "input.type" });
}

export const shownText = () => view().state.doc.toString();
export const tabs = () => screen.getAllByRole("tab").map((tab) => tab.textContent?.trim());
export const activeTab = () => screen.getByRole("tab", { selected: true }).textContent?.trim();
export const question = () => screen.findByRole("alertdialog");
export const noQuestion = () =>
  waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

export async function answer(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(within(await question()).getByRole("button", { name }));
}

export async function save({ fake, user }: ReturnType<typeof start>) {
  const before = fake.saves;
  await user.keyboard("{Control>}s{/Control}");
  await waitFor(() => expect(fake.saves).toBe(before + 1));
}

