import { history, historyKeymap, standardKeymap } from "@codemirror/commands";
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { fileIndentation } from "./indentation";
import { keepColouring } from "./keepColouring";
import { searching } from "./search";
import { surroundingBrackets } from "./surroundingBrackets";

// The colours are variables from app.css, which has them for light and dark.
const colours = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier], color: "var(--code-keyword)" },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: "var(--code-string)" },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: "var(--code-number)" },
  { tag: tags.comment, color: "var(--code-comment)", fontStyle: "italic" },
  { tag: [tags.typeName, tags.className, tags.namespace], color: "var(--code-type)" },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.propertyName),
      tags.definition(tags.variableName),
      tags.propertyName,
      tags.attributeName,
      tags.labelName,
    ],
    color: "var(--code-name)",
  },
  { tag: [tags.special(tags.variableName), tags.escape], color: "var(--code-type)" },
  { tag: tags.tagName, color: "var(--code-keyword)" },
  { tag: [tags.meta, tags.processingInstruction], color: "var(--code-comment)" },
  { tag: tags.heading, color: "var(--code-name)", fontWeight: "700" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: [tags.link, tags.url], color: "var(--code-name)", textDecoration: "underline" },
  { tag: tags.inserted, color: "var(--code-string)" },
  { tag: [tags.deleted, tags.invalid], color: "var(--code-error)" },
]);

const theme = EditorView.theme({
  "&": {
    height: "100%",
    color: "var(--text)",
    backgroundColor: "var(--paper)",
    fontSize: "calc(14px * var(--zoom, 1))",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    overflow: "auto",
    fontFamily: '"JetBrains Mono Variable", Consolas, monospace',
    lineHeight: "1.55",
  },
  ".cm-content": { caretColor: "var(--text)", padding: "8px 0" },
  ".cm-line": { padding: "0 12px" },
  ".cm-gutters": { color: "var(--faint)", backgroundColor: "var(--paper)", border: "none" },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 8px 0 16px" },
  ".cm-activeLine": { backgroundColor: "var(--active-line)" },
  ".cm-activeLineGutter": { color: "var(--text)", backgroundColor: "var(--active-line)" },
  ".cm-cursor": { borderLeftColor: "var(--text)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground":
    { backgroundColor: "var(--selection)" },
  ".cm-tooltip": {
    color: "var(--text)",
    backgroundColor: "var(--paper)",
    border: "1px solid var(--faint)",
    borderRadius: "6px",
  },
  ".cm-searchMatch": { backgroundColor: "var(--match)" },
  ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "var(--selected-match)" },
  "&.cm-focused .cm-matchingBracket": {
    backgroundColor: "var(--selection)",
    outline: "1px solid var(--faint)",
  },
  "&.cm-focused .cm-nonmatchingBracket": { color: "var(--code-error)", backgroundColor: "transparent" },
});

const look: Extension = [lineNumbers(), drawSelection(), syntaxHighlighting(colours), theme];

export const editorSetup: Extension = [
  look,
  highlightActiveLine(),
  highlightActiveLineGutter(),
  history(),
  bracketMatching(),
  surroundingBrackets,
  indentOnInput(),
  fileIndentation,
  searching,
  keepColouring,
  // Not CodeMirror's default shortcuts: the spec leaves them out, and the ones that move or delete
  // whole lines would leave their line endings behind.
  keymap.of([...standardKeymap, ...historyKeymap]),
  EditorView.contentAttributes.of({ "aria-label": "Text editor" }),
];

const diffTheme = EditorView.theme({
  "&.cm-editor.cm-merge-a .cm-changedLine": { backgroundColor: "var(--removed)" },
  "&.cm-editor.cm-merge-b .cm-changedLine": { backgroundColor: "var(--added)" },
  "&.cm-editor.cm-merge-a .cm-changedText": { background: "var(--removed-word)" },
  "&.cm-editor.cm-merge-b .cm-changedText": { background: "var(--added-word)" },
  "&.cm-editor.cm-merge-a .cm-changedLineGutter": { background: "var(--code-error)" },
  "&.cm-editor.cm-merge-b .cm-changedLineGutter": { background: "var(--code-string)" },
  "&.cm-editor.cm-merge-b": { borderLeft: "1px solid var(--active-line)" },
});

/** One side of Diff mode. Lines always wrap: the two sides have no scroll bar of their own. */
export function diffSetup(label: string): Extension {
  return [
    look,
    diffTheme,
    EditorView.lineWrapping,
    EditorState.tabSize.of(4),
    EditorState.readOnly.of(true),
    EditorView.editable.of(false),
    // Still to be reached with the keyboard, for scrolling and copying.
    EditorView.contentAttributes.of({ "aria-label": label, tabindex: "0" }),
  ];
}
