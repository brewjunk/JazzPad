import { Compartment, EditorState, type StateEffect, type Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { untrack } from "svelte";
import { editorSetup } from "./editorSetup";
import { type FileContents, type FileFormat, NEW_FILE_FORMAT } from "./ipc";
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

/** Where a file is on disk. */
export interface Place {
  path: string;
  /** The same for every path that leads to the file. */
  id: string;
}

/** One tab: the text of a file, and what is needed to save it as it was. */
export class OpenFile {
  /** `null` until a new file is saved. */
  place = $state.raw<Place | null>(null);
  /** Changes only if the user lets a file be converted. */
  format = $state.raw(NEW_FILE_FORMAT);
  readonly name = $derived.by(() => {
    if (this.place) return fileName(this.place.path);
    return this.number === 1 ? "Untitled" : `Untitled ${this.number}`;
  });
  #state = $state.raw() as EditorState;
  #saved = $state.raw() as Version;
  readonly modified = $derived.by(() => {
    const now = this.version;
    return !now.doc.eq(this.#saved.doc) || !sameLineEndings(now.endings, this.#saved.endings);
  });
  #language = new Compartment();
  #view: EditorView | null = null;
  /** Where the text was scrolled to when it was last on screen. */
  #scroll: StateEffect<unknown> | undefined;

  /** `number` tells files that were never saved apart. */
  constructor(
    place: Place | null,
    { text, format }: FileContents = { text: "", format: NEW_FILE_FORMAT },
    readonly number = 1,
  ) {
    this.place = place;
    this.format = format;
    this.#state = EditorState.create({
      doc: text,
      extensions: [editorSetup, keepLineEndings(text), this.#language.of([])],
    });
    this.#saved = this.version;
    void this.#loadLanguage();
  }

  /** Whether nothing would be missed if another file took this tab. */
  get isBlank(): boolean {
    return this.place === null && this.version.doc.length === 0;
  }

  /** What is in the editor now. It stays the same while the user types on. */
  get version(): Version {
    return { doc: this.#state.doc, endings: lineEndingsOf(this.#state) };
  }

  get contents(): FileContents {
    return { text: textWithLineEndings(this.#state), format: this.format };
  }

  /** `version` is what was written, which may be older than what is in the editor now. */
  markSaved(place: Place, version: Version, format: FileFormat) {
    this.#saved = version;
    this.format = format;
    if (place === this.place) return;
    this.place = place;
    void this.#loadLanguage();
  }

  /** Shows the file in `parent` until the returned function is called. */
  show(parent: HTMLElement): () => void {
    const view = new EditorView({
      parent,
      // The editor changes this state itself, so a change must not make it start again.
      state: untrack(() => this.#state),
      scrollTo: this.#scroll,
      dispatchTransactions: (transactions, view) => {
        view.update(transactions);
        this.#state = view.state;
      },
    });
    this.#view = view;
    view.focus();
    return () => {
      this.#scroll = view.scrollSnapshot();
      this.#view = null;
      view.destroy();
    };
  }

  focus() {
    this.#view?.focus();
  }

  async #loadLanguage() {
    const { place } = this;
    const load = place === null ? null : languageOf(this.name);
    // Without its language a file is plain text, which is still fine to edit.
    const language = await load?.().catch(() => null);
    if (place !== this.place) return;
    const effects = this.#language.reconfigure(language ?? []);
    if (this.#view) this.#view.dispatch({ effects });
    else this.#state = this.#state.update({ effects }).state;
  }
}
