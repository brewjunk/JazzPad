import type { Problem, SyntaxTool } from "./ipc";
import type { NamedLanguage } from "./languages";

export interface CheckResult {
  problems: Problem[];
  /** Something to know about the check itself. */
  note?: string;
  /** Nothing was checked. The note says why. */
  isSkipped?: boolean;
}

/** Asks a program on this PC, which only reads the text. `null` if it is not there or does not answer. */
export type AskTool = (tool: SyntaxTool, text: string) => Promise<Problem[] | null>;

const skipped = (note: string): CheckResult => ({ problems: [], note, isSkipped: true });

type Checker = (text: string, ask: AskTool, language: NamedLanguage) => Promise<CheckResult>;

/** Beyond this, the window would stand still for too long. */
const LONGEST = 2_000_000;
/** More do not help. The first one often causes the others. */
const MOST_PROBLEMS = 100;

const JSON_MESSAGES: Record<string, string> = {
  InvalidSymbol: "This is not a value that JSON knows",
  InvalidNumberFormat: "This is not a valid number",
  PropertyNameExpected: "A name in double quotes is missing here",
  ValueExpected: "A value is missing here",
  ColonExpected: "A colon is missing here",
  CommaExpected: "A comma is missing before this",
  CloseBraceExpected: "A closing } is missing",
  CloseBracketExpected: "A closing ] is missing",
  EndOfFileExpected: "Nothing may follow after the end of the value",
  InvalidCommentToken: "JSON does not allow comments",
  UnexpectedEndOfComment: "This comment does not end",
  UnexpectedEndOfString: "The closing quote is missing",
  UnexpectedEndOfNumber: "This number is not complete",
  InvalidUnicode: "This is not a valid \\u code",
  InvalidEscapeCharacter: "This is not a valid \\ code",
  InvalidCharacter: "This character is not allowed here",
};

const json =
  (isLenient: boolean): Checker =>
  async (text) => {
    const { parse, printParseErrorCode } = await import("jsonc-parser");
    const errors: import("jsonc-parser").ParseError[] = [];
    parse(text, errors, { disallowComments: !isLenient, allowTrailingComma: isLenient });
    // A word that is no value is then missed as a value too.
    const isRepeated = ({ error, offset }: import("jsonc-parser").ParseError, index: number) => {
      const before = errors[index - 1];
      return (
        before !== undefined &&
        printParseErrorCode(before.error) === "InvalidSymbol" &&
        printParseErrorCode(error) === "ValueExpected" &&
        text.slice(before.offset + before.length, offset).trim() === ""
      );
    };
    return {
      problems: errors.filter((error, index) => !isRepeated(error, index)).map(({ error, offset, length }) => {
        const code = printParseErrorCode(error);
        const problem = { from: offset, to: offset + length, message: JSON_MESSAGES[code] ?? code };
        if (!/[}\]]/.test(text.charAt(offset))) return problem;
        const comma = /,\s*$/.exec(text.slice(0, offset));
        if (comma) {
          return { from: comma.index, to: comma.index + 1, message: "A comma may not follow the last entry" };
        }
        return code === "CommaExpected"
          ? { ...problem, message: "This does not close the bracket that is open" }
          : problem;
      }),
    };
  };

const yaml: Checker = async (text) => {
  const { parseAllDocuments } = await import("yaml");
  const documents = parseAllDocuments(text, { prettyErrors: false, logLevel: "silent" });
  return {
    problems: [...documents].flatMap(({ errors }) =>
      errors.map(({ pos: [from, to], message }) => ({ from, to, message })),
    ),
  };
};

const toml: Checker = async (text) => {
  const { parse, TomlError } = await import("smol-toml");
  try {
    parse(text);
    return { problems: [] };
  } catch (error) {
    if (!(error instanceof TomlError)) throw error;
    const [first] = error.message.split("\n");
    const from = offsetOf(text, error.line, error.column);
    return { problems: [{ from, to: from + 1, message: capital(first.replace(/^Invalid TOML document: /, "")) }] };
  }
};

const xml: Checker = async (text) => {
  const found = new DOMParser().parseFromString(text, "application/xml").querySelector("parsererror");
  if (!found) return { problems: [] };
  // Such as "error on line 3 at column 5: Opening and ending tag mismatch".
  const [, line, column, message] = /(\d+)\D+(\d+): (.*)/.exec(found.textContent ?? "") ?? [];
  if (!message) return { problems: [{ from: 0, to: 1, message: "This is not valid XML" }] };
  const from = offsetOf(text, Number(line), Number(column));
  return { problems: [{ from, to: from + 1, message: capital(message) }] };
};

const javaScript: Checker = async (text) => {
  const [{ Parser }, { default: jsx }] = await Promise.all([import("acorn"), import("acorn-jsx")]);
  const parser = Parser.extend(jsx());
  const failures: { pos: number; message: string }[] = [];
  // Some valid files are only valid as one of the two.
  for (const sourceType of ["module", "script"] as const) {
    try {
      parser.parse(text, {
        ecmaVersion: "latest",
        sourceType,
        allowReturnOutsideFunction: sourceType === "script",
      });
      return { problems: [] };
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      failures.push(error as SyntaxError & { pos: number });
    }
  }
  // The attempt that got further says more about what the file is meant to be.
  const [{ pos, message }] = failures.sort((a, b) => b.pos - a.pos);
  return { problems: [{ from: pos, to: pos + 1, message: message.replace(/ \(\d+:\d+\)$/, "") }] };
};

/** With the parser of TypeScript itself. Types are not checked, because that needs the whole project. */
const typeScript =
  (fileName: string): Checker =>
  async (text) => {
    const { default: ts } = await import("typescript");
    const { diagnostics = [] } = ts.transpileModule(text, {
      fileName,
      reportDiagnostics: true,
      compilerOptions: { target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.Preserve },
    });
    return {
      problems: diagnostics.map(({ start = 0, length = 1, messageText }) => ({
        from: start,
        to: start + length,
        message: ts.flattenDiagnosticMessageText(messageText, " "),
      })),
    };
  };

/** With the parser that colours the text. It goes on after a mistake, but cannot say what is wrong. */
const rough: Checker = async (text, _ask, language) => {
  const { parser } = await language.load();
  const problems: Problem[] = [];
  let lastLine: number | null = null;
  parser.parse(text).iterate({
    enter({ type, from, to }) {
      if (!type.isError || problems.length === MOST_PROBLEMS) return;
      // One mistake often leaves several marks in its line.
      const line = text.lastIndexOf("\n", from - 1);
      if (line === lastLine) return;
      lastLine = line;
      const [word] = text.slice(from, Math.min(to, from + 30)).trim().split(/\s/);
      const message = word ? `“${word}” is not expected here` : "Something is missing here or just before";
      problems.push({ from, to, message });
    },
  });
  return {
    problems,
    note: `Checked roughly: JazzPad looks at the structure of ${language.name}, not at every rule.`,
  };
};

const withTool =
  (tool: SyntaxTool, name: string): Checker =>
  async (text, ask) => {
    const problems = await ask(tool, text);
    if (problems) return { problems, note: `Checked with ${name} on this PC.` };
    return skipped(`JazzPad needs ${name} on this PC for that, and got no answer from it.`);
  };

/** Not C, C++, Go and Java: in a test, their rough check called a fifth of the correct files wrong. */
const CHECKERS: Record<string, Checker> = {
  JSON: json(false),
  "JSON with comments": json(true),
  YAML: yaml,
  TOML: toml,
  XML: xml,
  JavaScript: javaScript,
  JSX: javaScript,
  Python: withTool("python", "Python"),
  PowerShell: withTool("powershell", "Windows PowerShell"),
  TypeScript: typeScript("file.ts"),
  TSX: typeScript("file.tsx"),
  HTML: rough,
  CSS: rough,
  SCSS: rough,
  Rust: rough,
  PHP: rough,
};

function checkerOf(language: NamedLanguage | null, fileName: string): Checker | undefined {
  // It is coloured as HTML, but has signs that HTML does not allow.
  if (!language || /\.svelte$/i.test(fileName)) return undefined;
  // These are JSON by name, but the programs that read them allow comments.
  if (language.name === "JSON" && /^(?:ts|js)config\b/i.test(fileName)) return json(true);
  return CHECKERS[language.name];
}

/** Only JSON, with or without comments. */
export const canTidy = (language: NamedLanguage | null) => language?.name.startsWith("JSON") ?? false;

export const canCheck = (language: NamedLanguage | null, fileName: string) =>
  checkerOf(language, fileName) !== undefined;

/** The text of a JSON file with every value on a line of its own, or `null` if it has mistakes. */
export async function tidyJson(
  text: string,
  language: NamedLanguage | null,
  fileName: string,
  indent: string,
): Promise<string | null> {
  const { problems, isSkipped } = await checkSyntax(text, language, fileName, async () => null);
  if (isSkipped || problems.length > 0) return null;
  const { applyEdits, format } = await import("jsonc-parser");
  const insertSpaces = indent !== "\t";
  const options = { insertSpaces, tabSize: insertSpaces ? indent.length : 4, eol: "\n" };
  return applyEdits(text, format(text, undefined, options));
}

/** The problems come in the order of the text, and lie within it. */
export async function checkSyntax(
  text: string,
  language: NamedLanguage | null,
  fileName: string,
  ask: AskTool,
): Promise<CheckResult> {
  const checker = checkerOf(language, fileName);
  if (!checker || !language) return skipped("JazzPad cannot check this language.");
  if (text.length > LONGEST) return skipped("This file is too long.");
  const { problems, ...about } = await checker(text, ask, language);
  const inText = problems.map(({ from, to, message }) => {
    // What is missing at the end still needs a letter to mark.
    const start = Math.max(0, Math.min(from, text.length - 1));
    return { from: start, to: Math.min(Math.max(to, start + 1), text.length), message };
  });
  const seen = new Set<number>();
  return {
    problems: inText
      .sort((a, b) => a.from - b.from)
      .filter(({ from }) => !seen.has(from) && seen.add(from))
      .slice(0, MOST_PROBLEMS),
    ...about,
  };
}

/** Both count from 1. */
function offsetOf(text: string, line: number, column: number): number {
  let start = 0;
  for (let current = 1; current < line; current += 1) {
    const end = text.indexOf("\n", start);
    if (end < 0) break;
    start = end + 1;
  }
  return Math.min(start + column - 1, text.length);
}

const capital = (message: string) => message.charAt(0).toUpperCase() + message.slice(1);
