import { indentLess, indentMore } from "@codemirror/commands";
import { indentUnit } from "@codemirror/language";
import { countColumn, EditorState, type Extension, StateField, type Text } from "@codemirror/state";
import { type Command, keymap } from "@codemirror/view";

const NO_STYLE_TO_COPY = "    ";
/** Enough to recognise a style, and quick enough to do again at every key press. */
const LINES_LOOKED_AT = 1000;
const WIDEST = 8;

/** What the file indents with: a tab, or the number of spaces most lines go deeper by. */
function indentationOf(doc: Text): string {
  let tabs = 0;
  let spaces = 0;
  const steps = new Map<number, number>();
  let previous = 0;
  const lines = doc.iterLines(1, Math.min(doc.lines, LINES_LOOKED_AT) + 1);
  for (const line of lines) {
    const [indent] = /^[ \t]*/.exec(line) as RegExpExecArray;
    if (indent.length === line.length) continue;
    if (indent.startsWith("\t")) tabs += 1;
    else {
      if (indent.length > 1) spaces += 1;
      const step = indent.length - previous;
      if (step >= 2 && step <= WIDEST) steps.set(step, (steps.get(step) ?? 0) + 1);
      previous = indent.length;
    }
  }
  if (tabs > spaces) return "\t";
  const [mostCommon] = [...steps].sort(([a, timesA], [b, timesB]) => timesB - timesA || a - b);
  return mostCommon ? " ".repeat(mostCommon[0]) : NO_STYLE_TO_COPY;
}

const indentationField = StateField.define<string>({
  create: ({ doc }) => indentationOf(doc),
  update: (indentation, { docChanged, newDoc }) =>
    docChanged ? indentationOf(newDoc) : indentation,
  provide: (field) => indentUnit.from(field),
});

/** Indents the selected lines. Without a selection, it fills up to the next step at the cursor. */
const indent: Command = (view) => {
  const { state } = view;
  if (state.selection.ranges.some(({ empty }) => !empty)) return indentMore(view);
  const unit = state.facet(indentUnit);
  const filled = (pos: number) => {
    if (unit === "\t") return unit;
    const line = state.doc.lineAt(pos);
    const column = countColumn(line.text.slice(0, pos - line.from), state.tabSize);
    return " ".repeat(unit.length - (column % unit.length));
  };
  view.dispatch(
    state.update(state.replaceSelection(filled(state.selection.main.head)), {
      scrollIntoView: true,
      userEvent: "input",
    }),
  );
  return true;
};

/** Tab and auto-indent follow the style of the file itself, or use 4 spaces. */
export const fileIndentation: Extension = [
  indentationField,
  EditorState.tabSize.of(4),
  keymap.of([{ key: "Tab", run: indent, shift: indentLess }]),
];
