import { invertedEffects } from "@codemirror/commands";
import {
  type ChangeSet,
  type EditorState,
  type Extension,
  RangeSet,
  RangeSetBuilder,
  RangeValue,
  StateEffect,
  StateField,
} from "@codemirror/state";

/**
 * CodeMirror ends every line with "\n". This keeps the real line endings beside the text, so that
 * they follow every edit, undo and redo. Only the ones that differ from the usual one are stored.
 */

type LineEnding = "\r\n" | "\n" | "\r";

/** Lies on the "\n" of a line that has another ending than usual. */
class UnusualEnding extends RangeValue {
  // Text typed on either side of the line break is not part of it.
  startSide = 1;
  endSide = -1;

  constructor(readonly ending: LineEnding) {
    super();
  }

  eq(other: RangeValue) {
    return other instanceof UnusualEnding && other.ending === this.ending;
  }
}

export interface LineEndings {
  /** The most common one in the file. New lines get it. */
  usual: LineEnding;
  unusual: RangeSet<UnusualEnding>;
}

interface EndingAt {
  pos: number;
  mark: UnusualEnding;
}

const restoreEndings = StateEffect.define<EndingAt[]>({
  map: (endings, changes) =>
    endings.map(({ pos, mark }) => ({ pos: changes.mapPos(pos, 1), mark })),
});

const lineEndingsField = StateField.define<LineEndings>({
  create: () => readLineEndings(""),
  update(endings, transaction) {
    let { unusual } = endings;
    // Mapping alone would leave a mark on text that replaces the line break.
    const deleted = new Set(deletedEndings(unusual, transaction.changes).map(({ pos }) => pos));
    if (deleted.size > 0) unusual = unusual.update({ filter: (from) => !deleted.has(from) });
    unusual = unusual.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (!effect.is(restoreEndings)) continue;
      unusual = unusual.update({
        add: effect.value.map(({ pos, mark }) => mark.range(pos, pos + 1)),
        sort: true,
      });
    }
    return unusual === endings.unusual ? endings : { ...endings, unusual };
  },
});

function deletedEndings(unusual: RangeSet<UnusualEnding>, changes: ChangeSet): EndingAt[] {
  const deleted: EndingAt[] = [];
  changes.iterChangedRanges((from, to) => {
    unusual.between(from, to, (start, end, mark) => {
      if (start >= from && end <= to) deleted.push({ pos: start, mark });
    });
  });
  return deleted;
}

/** Undoing a deletion brings back the endings that were deleted. */
const undoRestoresEndings = invertedEffects.of((transaction) => {
  const { unusual } = transaction.startState.field(lineEndingsField);
  const deleted = deletedEndings(unusual, transaction.changes);
  return deleted.length > 0 ? [restoreEndings.of(deleted)] : [];
});

function readLineEndings(text: string): LineEndings {
  const counts: Record<LineEnding, number> = { "\r\n": 0, "\n": 0, "\r": 0 };
  for (const [ending] of text.matchAll(/\r\n?|\n/g)) counts[ending as LineEnding] += 1;
  // A file without line breaks counts as new: Windows line endings.
  const usual = (["\r\n", "\n", "\r"] as const).reduce((best, ending) =>
    counts[ending] > counts[best] ? ending : best,
  );

  const unusual = new RangeSetBuilder<UnusualEnding>();
  if (counts[usual] < counts["\r\n"] + counts["\n"] + counts["\r"]) {
    let removed = 0;
    for (const match of text.matchAll(/\r\n?|\n/g)) {
      const ending = match[0] as LineEnding;
      const pos = match.index - removed;
      if (ending !== usual) unusual.add(pos, pos + 1, new UnusualEnding(ending));
      removed += ending.length - 1;
    }
  }
  return { usual, unusual: unusual.finish() };
}

/** Remembers the line endings of `text`, which must also be the text the editor starts with. */
export function keepLineEndings(text: string): Extension {
  return [lineEndingsField.init(() => readLineEndings(text)), undoRestoresEndings];
}

export function lineEndingsOf(state: EditorState): LineEndings {
  return state.field(lineEndingsField);
}

export function sameLineEndings(a: LineEndings, b: LineEndings): boolean {
  return a === b || (a.usual === b.usual && RangeSet.eq([a.unusual], [b.unusual]));
}

export function textWithLineEndings(state: EditorState): string {
  const { usual, unusual } = lineEndingsOf(state);
  const { doc } = state;
  const parts: string[] = [];
  let lastPart = "";
  const add = (part: string) => {
    if (part === "") return;
    // An edit can bring a lone "\r" and a "\n" together. They would read as one line break, so
    // the second one becomes "\r\n". A file as it was opened never has this.
    if (part.startsWith("\n") && lastPart.endsWith("\r")) parts.push("\r");
    parts.push(part);
    lastPart = part;
  };
  let pos = 0;
  for (const cursor = unusual.iter(); cursor.value; cursor.next()) {
    add(doc.sliceString(pos, cursor.from, usual));
    add(cursor.value.ending);
    pos = cursor.to;
  }
  add(doc.sliceString(pos, doc.length, usual));
  return parts.join("");
}
