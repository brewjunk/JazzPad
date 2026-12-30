import { search, SearchQuery, setSearchQuery } from "@codemirror/search";
import {
  type EditorState,
  type Extension,
  type Range,
  StateEffect,
  StateField,
} from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";

/** What the find bar asks for. */
export interface Search {
  text: string;
  replacement: string;
  matchCase: boolean;
  wholeWord: boolean;
  /** Only then do `\n` and `\t` have a meaning, in both the text and the replacement. */
  regexp: boolean;
}

export interface Match {
  from: number;
  to: number;
}

/** Counting the matches of a longer text would hold up typing. */
const LONGEST_COUNTED = 2_000_000;
export const MOST_COUNTED = 9_999;
/** How far outside the screen a match may begin or end. */
const MARGIN = 250;

/**
 * Plain text becomes a regular expression too: CodeMirror's own search for it takes seconds in a
 * file of 20 MB.
 */
export function queryOf({ text, replacement, matchCase, wholeWord, regexp }: Search): SearchQuery {
  return new SearchQuery({
    search: regexp ? text : text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"),
    replace: regexp ? replacement : replacement.replaceAll("$", "$$$$"),
    caseSensitive: matchCase,
    wholeWord,
    regexp: true,
    literal: !regexp,
  });
}

const highlightEffect = StateEffect.define<SearchQuery | null>();

/** The query whose matches are marked, as long as the find bar is open. */
const highlighted = StateField.define<SearchQuery | null>({
  create: () => null,
  update(query, { effects }) {
    for (const effect of effects) if (effect.is(highlightEffect)) query = effect.value;
    return query;
  },
});

const match = Decoration.mark({ class: "cm-searchMatch" });
const selectedMatch = Decoration.mark({ class: "cm-searchMatch cm-searchMatch-selected" });

function visibleMatches({ state, visibleRanges }: EditorView): DecorationSet {
  const query = state.field(highlighted);
  if (!query?.valid) return Decoration.none;
  const { main } = state.selection;
  const marks: Range<Decoration>[] = [];
  let marked = 0;
  for (const range of visibleRanges) {
    const start = Math.max(range.from - MARGIN, marked);
    const cursor = query.getCursor(state, start, Math.min(range.to + MARGIN, state.doc.length));
    for (let next = cursor.next(); !next.done; next = cursor.next()) {
      const { from, to } = next.value;
      // A regular expression can match nothing, which cannot be marked.
      if (from === to) continue;
      marks.push((from === main.from && to === main.to ? selectedMatch : match).range(from, to));
      marked = to;
    }
  }
  return Decoration.set(marks);
}

const highlighter = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = visibleMatches(view);
    }

    update({ view, startState, state, docChanged, selectionSet, viewportChanged }: ViewUpdate) {
      const isOther = startState.field(highlighted) !== state.field(highlighted);
      if (docChanged || selectionSet || viewportChanged || isOther) {
        this.decorations = visibleMatches(view);
      }
    }
  },
  { decorations: ({ decorations }) => decorations },
);

export const searching: Extension = [search(), highlighted, highlighter];

/** Makes this the query that CodeMirror's search commands use. */
export function useQuery(query: SearchQuery): StateEffect<unknown> {
  return setSearchQuery.of(query);
}

export function highlightMatches(query: SearchQuery | null): StateEffect<unknown> {
  return highlightEffect.of(query);
}

/** The first match from `from` on, going round at the end. */
export function firstMatch(state: EditorState, query: SearchQuery, from: number): Match | null {
  if (!query.valid) return null;
  const after = query.getCursor(state, from).next();
  if (!after.done) return after.value;
  const before = query.getCursor(state).next();
  return before.done ? null : before.value;
}

/** At most one more than `MOST_COUNTED`, or `null` if the text is too long to count them all. */
export function allMatches(state: EditorState, query: SearchQuery): Match[] | null {
  if (!query.valid) return [];
  if (state.doc.length > LONGEST_COUNTED) return null;
  const matches: Match[] = [];
  const cursor = query.getCursor(state);
  for (let next = cursor.next(); !next.done; next = cursor.next()) {
    matches.push({ from: next.value.from, to: next.value.to });
    if (matches.length > MOST_COUNTED) break;
  }
  return matches;
}
