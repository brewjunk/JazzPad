import { indentUnit } from "@codemirror/language";
import { type Diagnostic, forEachDiagnostic, lintGutter, setDiagnostics } from "@codemirror/lint";
import {
  findNext,
  findPrevious,
  replaceAll,
  replaceNext,
  type SearchQuery,
} from "@codemirror/search";
import {
  Compartment,
  EditorState,
  type StateEffect,
  type Text,
  type TransactionSpec,
} from "@codemirror/state";
import { type Command, EditorView } from "@codemirror/view";
import { untrack } from "svelte";
import { editorSetup } from "./editorSetup";
import {
  type FileContents,
  type FileFormat,
  type FileVersion,
  NEW_FILE_FORMAT,
  type OpenedFile,
} from "./ipc";
import type { CheckResult } from "./syntaxCheck";
import { languageOf, type NamedLanguage } from "./languages";
import {
  keepLineEndings,
  kindsOfLineEnding,
  type LineEnding,
  lineEndingsOf,
  replaceText,
  sameLineEndings,
  switchLineEndings,
  textWithLineEndings,
  type Version,
} from "./lineEndings";
import { fileName } from "./paths";
import { allMatches, firstMatch, highlightMatches, type Match, useQuery } from "./search";

/** Where a file is on disk. */
export interface Place {
  path: string;
  /** The same for every path that leads to the file. */
  id: string;
}

/** The name that `src-tauri/src/launch.rs` gives a file from the New menu of Explorer. */
const UNTITLED = /^Untitled(?: \(\d+\))?$/;

/** One tab: the text of a file, and what is needed to save it as it was. */
export class OpenFile {
  /** For its recovery copy. */
  readonly id = crypto.randomUUID();
  /** `null` until a new file is saved. */
  place = $state.raw<Place | null>(null);
  /** An empty file from the New menu of Explorer, which gets its real name when it is saved. */
  isUnnamed = $state(false);
  /** Changes only if the user lets a file be converted. */
  format = $state.raw(NEW_FILE_FORMAT);
  readonly name = $derived.by(() => {
    if (this.place) return fileName(this.place.path);
    return this.number === 1 ? "Untitled" : `Untitled ${this.number}`;
  });
  #state = $state.raw() as EditorState;
  #saved = $state.raw() as Version;
  /** What is on disk as far as the user knows. `null` until a new file is saved. */
  onDisk: FileVersion | null = null;
  /** Another program deleted or moved the file. */
  isMissing = $state(false);
  /** The user knows that the disk has something else, and keeps this text. */
  #isKept = $state(false);
  readonly modified = $derived.by(() => this.isMissing || this.hasEdits);
  /** Whether loading the file again would lose something. */
  readonly hasEdits: boolean = $derived.by(() => {
    if (this.#isKept) return true;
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
    this.#pickedWrap ?? (this.place === null || this.isUnnamed || /\.(?:txt|log)$/i.test(this.name)),
  );
  /** Counted from 1. */
  readonly cursor = $derived.by(() => {
    const { head } = this.#state.selection.main;
    const line = this.#state.doc.lineAt(head);
    return { line: line.number, column: head - line.from + 1 };
  });
  /** From where to where the user has selected. */
  readonly selected: Match & { head: number } = $derived(this.#state.selection.main);
  readonly #doc: Text = $derived(this.#state.doc);
  /** Every kind the file has, the most common one first. */
  readonly lineEndings: LineEnding[] = $derived(kindsOfLineEnding(this.#state));
  /** What `switchLineEndings` gives every line. */
  readonly otherLineEnding: LineEnding = $derived.by(() => {
    const [usual, ...others] = this.lineEndings;
    if (others.length > 0) return usual === "\n" ? "\n" : "\r\n";
    return usual === "\r\n" ? "\n" : "\r\n";
  });
  /** What the last check of the syntax found, and in which text. */
  #check = $state.raw<(CheckResult & { doc: Text }) | null>(null);
  /** The marks move along with the text while the user corrects it. */
  #marks: Diagnostic[] = [];
  readonly check: CheckResult | null = $derived(this.#check);
  /** Whether the text is still the one that was checked. */
  readonly isCheckFresh: boolean = $derived(this.#check?.doc === this.#doc);
  isChecking = $state(false);
  #languageSupport = new Compartment();
  #problemGutter = new Compartment();
  #wrapping = new Compartment();
  #view: EditorView | null = null;
  /** Where the text was scrolled to when it was last on screen. */
  #scroll: StateEffect<unknown> | undefined;

  /** `number` tells files that were never saved apart. */
  constructor(
    place: Place | null,
    { text, format, version }: FileContents & Partial<OpenedFile> = {
      text: "",
      format: NEW_FILE_FORMAT,
    },
    readonly number = 1,
  ) {
    this.place = place;
    this.format = format;
    this.onDisk = version ?? null;
    this.isUnnamed = place !== null && UNTITLED.test(fileName(place.path)) && version?.length === 0;
    this.#state = EditorState.create({
      doc: text,
      extensions: [
        editorSetup,
        keepLineEndings(text),
        this.#languageSupport.of([]),
        this.#problemGutter.of([]),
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
    return { text: textWithLineEndings(this.version), format: this.format };
  }

  /** `version` is what was written, which may be older than what is in the editor now. */
  markSaved(place: Place, version: Version, format: FileFormat, onDisk: FileVersion) {
    this.#saved = version;
    this.format = format;
    this.#nowOnDisk(onDisk);
    this.isUnnamed = false;
    if (place === this.place) return;
    this.place = place;
    this.#followName();
  }

  /** Takes over what another program wrote. Undo brings the text from before back. */
  reload({ text, format, version }: OpenedFile) {
    this.#dispatch(replaceText(this.#state, text));
    this.isUnnamed &&= version.length === 0;
    this.#saved = this.version;
    this.format = format;
    this.#nowOnDisk(version);
  }

  /** Brings back unsaved text that was based on the version `seen`. */
  recover(text: string, format: FileFormat, seen: FileVersion | null) {
    this.#dispatch(replaceText(this.#state, text));
    this.format = format;
    // If the disk has another version by now, the next check finds out.
    this.onDisk = seen ?? this.onDisk;
  }

  /** The user has decided against what another program wrote. */
  keep(onDisk: FileVersion) {
    this.#nowOnDisk(onDisk);
    this.#isKept = true;
  }

  #nowOnDisk(version: FileVersion) {
    this.onDisk = version;
    this.isMissing = false;
    this.#isKept = false;
  }

  pickLanguage(language: NamedLanguage | null) {
    this.#pickedLanguage = language;
    this.forgetCheck();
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

  /** Marks what a check of the text `doc` found. */
  showCheck(doc: Text, result: CheckResult) {
    this.#check = { ...result, doc };
    this.#mark(result.problems.map((problem) => ({ ...problem, severity: "error" })));
  }

  forgetCheck() {
    if (!this.#check) return;
    this.#check = null;
    this.#mark([]);
  }

  #mark(marks: Diagnostic[]) {
    this.#marks = marks;
    this.#dispatch({
      effects: this.#problemGutter.reconfigure(marks.length > 0 ? lintGutter() : []),
    });
    this.#dispatch(setDiagnostics(untrack(() => this.#state), marks));
  }

  /** Where the line and column of a problem were when the text was checked. */
  placeOfProblem(index: number): { line: number; column: number } {
    const { doc, problems } = this.#check as CheckResult & { doc: Text };
    const { from } = problems[index];
    const line = doc.lineAt(from);
    return { line: line.number, column: from - line.from + 1 };
  }

  goToProblem(index: number) {
    const at = this.#placesOfMarks().find(({ mark }) => mark === this.#marks[index])?.from;
    // The user has deleted that part.
    if (at === undefined) return;
    this.#dispatch({
      selection: { anchor: at },
      effects: EditorView.scrollIntoView(at, { y: "center" }),
    });
  }

  /** Goes on from the cursor, and round at the ends. */
  goToNextProblem(step: 1 | -1) {
    const { head } = this.selected;
    const places = this.#placesOfMarks();
    if (step < 0) places.reverse();
    const next = places.find(({ from }) => (step > 0 ? from > head : from < head)) ?? places[0];
    if (next) this.goToProblem(this.#marks.indexOf(next.mark));
  }

  #placesOfMarks(): { mark: Diagnostic; from: number }[] {
    const places: { mark: Diagnostic; from: number }[] = [];
    forEachDiagnostic(
      untrack(() => this.#state),
      (mark, from) => places.push({ mark, from }),
    );
    return places.sort((a, b) => a.from - b.from);
  }

  /** What the file indents with. */
  get indent(): string {
    return this.#state.facet(indentUnit);
  }

  /** Replaces the whole text as one step of undo. Its line endings stay. */
  rewrite(text: string) {
    const { doc } = this.#state;
    if (text === doc.toString()) return;
    this.#dispatch({
      changes: { from: 0, to: doc.length, insert: text },
      selection: { anchor: 0 },
      effects: EditorView.scrollIntoView(0),
      userEvent: "input",
    });
  }

  /** The selected text, if it is something to search for. */
  get textToFind(): string | null {
    const { from, to } = this.selected;
    const isOneLine = from < to && to <= this.#doc.lineAt(from).to;
    return isOneLine ? this.#doc.sliceString(from, to) : null;
  }

  /** `null` if the text is too long to count them. */
  matchesOf(query: SearchQuery): Match[] | null {
    // Moving the cursor changes nothing about them.
    void this.#doc;
    return allMatches(
      untrack(() => this.#state),
      query,
    );
  }

  /** Marks every match until this is called with `null`. */
  showMatches(query: SearchQuery | null) {
    this.#dispatch({ effects: highlightMatches(query) });
  }

  /** Selects the match at the cursor or the next one, while the user is still typing the query. */
  selectMatch(query: SearchQuery) {
    const match = firstMatch(this.#state, query, this.selected.from);
    if (!match) return;
    this.#dispatch({
      selection: { anchor: match.from, head: match.to },
      effects: EditorView.scrollIntoView(match.from, { y: "center" }),
    });
  }

  findNext(query: SearchQuery) {
    this.#search(findNext, query);
  }

  findPrevious(query: SearchQuery) {
    this.#search(findPrevious, query);
  }

  /** Replaces the match that is selected, and selects the next one. */
  replace(query: SearchQuery) {
    this.#search(replaceNext, query);
  }

  replaceAll(query: SearchQuery) {
    this.#search(replaceAll, query);
  }

  #search(command: Command, query: SearchQuery) {
    if (!this.#view || !query.valid) return;
    this.#view.dispatch({ effects: useQuery(query) });
    command(this.#view);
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
    else this.#state = untrack(() => this.#state).update(change).state;
  }

  /** The name decides about everything the user has not. */
  #followName() {
    this.forgetCheck();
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
