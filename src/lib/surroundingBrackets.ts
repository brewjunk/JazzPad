import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { Decoration, type DecorationSet, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { getStyleTags, tags } from "@lezer/highlight";

const OPEN = "([{";
const CLOSE = ")]}";
/** How far to look each way, so that moving the cursor stays quick in large files. */
const FARTHEST = 50_000;

const mark = Decoration.mark({ class: "cm-matchingBracket" });

/** Whether the character is part of a string, a comment or the like, where brackets are only text. */
function isText(state: EditorState, at: number): boolean {
  const style = getStyleTags(syntaxTree(state).resolveInner(at, 1));
  return !!style?.tags.some((tag) => tag.set.includes(tags.literal) || tag.set.includes(tags.comment));
}

/** The first bracket in that direction whose partner is not on the way, or null if they do not add up. */
function findUnpaired(state: EditorState, from: number, direction: 1 | -1): number | null {
  const [entering, leaving] = direction > 0 ? [OPEN, CLOSE] : [CLOSE, OPEN];
  const start = direction > 0 ? from : Math.max(0, from - FARTHEST);
  const text = state.sliceDoc(start, direction > 0 ? from + FARTHEST : from);
  const inside: number[] = [];
  for (let i = direction > 0 ? 0 : text.length - 1; i >= 0 && i < text.length; i += direction) {
    const enters = entering.indexOf(text[i]);
    const leaves = leaving.indexOf(text[i]);
    if ((enters < 0 && leaves < 0) || isText(state, start + i)) continue;
    if (enters >= 0) inside.push(enters);
    else if (!inside.length) return start + i;
    else if (inside.pop() !== leaves) return null;
  }
  return null;
}

function marks(state: EditorState): DecorationSet {
  const { empty, head } = state.selection.main;
  // At a bracket, CodeMirror's own bracketMatching marks that one and its partner.
  if (!empty || /[()[\]{}]/.test(state.sliceDoc(Math.max(0, head - 1), head + 1))) return Decoration.none;
  const open = findUnpaired(state, head, -1);
  if (open === null) return Decoration.none;
  const close = findUnpaired(state, head, 1);
  if (close === null) return Decoration.none;
  if (OPEN.indexOf(state.sliceDoc(open, open + 1)) !== CLOSE.indexOf(state.sliceDoc(close, close + 1))) {
    return Decoration.none;
  }
  return Decoration.set([mark.range(open, open + 1), mark.range(close, close + 1)]);
}

/** Marks the nearest pair of brackets around the cursor. */
export const surroundingBrackets = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    private waiting = false;

    constructor(view: { state: EditorState }) {
      this.decorations = marks(view.state);
    }

    update(update: ViewUpdate) {
      const coloured = syntaxTree(update.startState) !== syntaxTree(update.state);
      if (!update.docChanged && !update.selectionSet && !coloured && !this.waiting) return;
      // Changing the marks would disturb a character that is still being composed.
      this.waiting = update.view.composing;
      this.decorations = this.waiting ? this.decorations.map(update.changes) : marks(update.state);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);
