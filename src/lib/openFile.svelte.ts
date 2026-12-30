import { Compartment, EditorState, type Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { untrack } from "svelte";
import { editorSetup } from "./editorSetup";
import type { FileContents } from "./ipc";
import { languageOf } from "./languages";
import {
  keepLineEndings,
  type LineEndings,
  lineEndingsOf,
  sameLineEndings,
  textWithLineEndings,
} from "./lineEndings";
import { fileName } from "./paths";

export interface Version {
  readonly doc: Text;
  readonly endings: LineEndings;
}

/** A file in the editor: its text, and what is needed to save it as it was. */
export class OpenFile {
  /** `null` until a new file is saved. */
  path = $state<string | null>(null);
  readonly bom: boolean;
  readonly name = $derived(this.path === null ? "Untitled" : fileName(this.path));
  #state = $state.raw() as EditorState;
  #saved = $state.raw() as Version;
  readonly modified = $derived.by(() => {
    const now = this.version;
    return !now.doc.eq(this.#saved.doc) || !sameLineEndings(now.endings, this.#saved.endings);
  });
  #language = new Compartment();
  #view: EditorView | null = null;

  constructor(path: string | null = null, { text, bom }: FileContents = { text: "", bom: false }) {
    this.path = path;
    this.bom = bom;
    this.#state = EditorState.create({
      doc: text,
      extensions: [editorSetup, keepLineEndings(text), this.#language.of([])],
    });
    this.#saved = this.version;
    void this.#loadLanguage();
  }

  /** What is in the editor now. It stays the same while the user types on. */
  get version(): Version {
    return { doc: this.#state.doc, endings: lineEndingsOf(this.#state) };
  }

  get contents(): FileContents {
    return { text: textWithLineEndings(this.#state), bom: this.bom };
  }

  /** `version` is what was written, which may be older than what is in the editor now. */
  markSaved(path: string, version: Version) {
    this.#saved = version;
    if (path === this.path) return;
    this.path = path;
    void this.#loadLanguage();
  }

  /** Shows the file in `parent` until the returned function is called. */
  show(parent: HTMLElement): () => void {
    const view = new EditorView({
      parent,
      // The editor changes this state itself, so a change must not make it start again.
      state: untrack(() => this.#state),
      dispatchTransactions: (transactions, view) => {
        view.update(transactions);
        this.#state = view.state;
      },
    });
    this.#view = view;
    view.focus();
    return () => {
      this.#view = null;
      view.destroy();
    };
  }

  focus() {
    this.#view?.focus();
  }

  async #loadLanguage() {
    const { path } = this;
    const load = path === null ? null : languageOf(this.name);
    // Without its language a file is plain text, which is still fine to edit.
    const language = await load?.().catch(() => null);
    if (path !== this.path) return;
    const effects = this.#language.reconfigure(language ?? []);
    if (this.#view) this.#view.dispatch({ effects });
    else this.#state = this.#state.update({ effects }).state;
  }
}
