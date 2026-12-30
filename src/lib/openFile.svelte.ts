import {
  Compartment,
  EditorState,
  type StateEffect,
  type Text,
  type TransactionSpec,
} from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { untrack } from "svelte";
import { editorSetup } from "./editorSetup";
import { type FileContents, type FileFormat, NEW_FILE_FORMAT } from "./ipc";
import { languageOf, type NamedLanguage } from "./languages";
import {
  keepLineEndings,
  kindsOfLineEnding,
  type LineEnding,
  type LineEndings,
  lineEndingsOf,
  sameLineEndings,
  switchLineEndings,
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
    if (!now.doc.eq(this.#saved.doc)) return true;
    // Without line breaks there is nothing that could differ.
    return now.doc.lines > 1 && !sameLineEndings(now.endings, this.#saved.endings);
  });
  /** `undefined` as long as the file name decides. */
  #pickedLanguage = $state.raw<NamedLanguage | null>();
  /** `null` for plain text. */
  readonly language: NamedLanguage | null = $derived.by(() => {
    if (this.#pickedLanguage !== undefined) return this.#pickedLanguage;
    return this.place ? languageOf(this.name) : null;
  });
  #pickedWrap = $state.raw<boolean>();
  /** Whether long lines go on below. New files are saved as `.txt` unless the user decides. */
  readonly wraps: boolean = $derived(
    this.#pickedWrap ?? (this.place === null || /\.(?:txt|log)$/i.test(this.name)),
  );
  /** Counted from 1. */
  readonly cursor = $derived.by(() => {
    const { head } = this.#state.selection.main;
    const line = this.#state.doc.lineAt(head);
    return { line: line.number, column: head - line.from + 1 };
  });
  /** Every kind the file has, the most common one first. */
  readonly lineEndings: LineEnding[] = $derived(kindsOfLineEnding(this.#state));
  /** What `switchLineEndings` gives every line. */
  readonly otherLineEnding: LineEnding = $derived.by(() => {
    const [usual, ...others] = this.lineEndings;
    if (others.length > 0) return usual === "\n" ? "\n" : "\r\n";
    return usual === "\r\n" ? "\n" : "\r\n";
  });
  #languageSupport = new Compartment();
  #wrapping = new Compartment();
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
      extensions: [
        editorSetup,
        keepLineEndings(text),
        this.#languageSupport.of([]),
        this.#wrapping.of(wrapping(this.wraps)),
      ],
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
    this.#followName();
  }

  pickLanguage(language: NamedLanguage | null) {
    this.#pickedLanguage = language;
    void this.#loadLanguage();
  }

  toggleWrap() {
    this.#pickedWrap = !this.wraps;
    this.#applyWrap();
  }

  switchLineEndings() {
    this.#dispatch(switchLineEndings(this.otherLineEnding));
  }

  /** Both count from 1. Goes to the last line or column if there are fewer. */
  goTo(line: number, column = 1) {
    const { doc } = this.#state;
    const { from, to } = doc.line(Math.min(Math.max(line, 1), doc.lines));
    const anchor = Math.min(from + Math.max(column, 1) - 1, to);
    this.#dispatch({
      selection: { anchor },
      effects: EditorView.scrollIntoView(anchor, { y: "center" }),
    });
  }

  /** The letters have another size now. */
  resized() {
    this.#view?.requestMeasure();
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

  #dispatch(change: TransactionSpec) {
    if (this.#view) this.#view.dispatch(change);
    else this.#state = this.#state.update(change).state;
  }

  /** The name decides about everything the user has not. */
  #followName() {
    this.#applyWrap();
    void this.#loadLanguage();
  }

  #applyWrap() {
    this.#dispatch({ effects: this.#wrapping.reconfigure(wrapping(this.wraps)) });
  }

  async #loadLanguage() {
    const { language } = this;
    // Without its language a file is plain text, which is still fine to edit.
    const support = await language?.load().catch(() => null);
    if (language !== this.language) return;
    this.#dispatch({ effects: this.#languageSupport.reconfigure(support ?? []) });
  }
}

function wrapping(wraps: boolean) {
  return wraps ? EditorView.lineWrapping : [];
}
