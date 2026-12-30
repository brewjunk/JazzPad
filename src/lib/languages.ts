import { type Language, LanguageDescription, StreamLanguage } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { tags } from "@lezer/highlight";

type Load = () => Promise<Language>;

function known(name: string): Load {
  return async () => {
    const description = LanguageDescription.matchLanguageName(languages, name, false);
    if (!description) throw new Error(`CodeMirror has no language called ${name}`);
    // Only the language: the rest of the support adds completion and closes tags by itself.
    return (await description.load()).language;
  };
}

/** Unlike CodeMirror's usual JSON, this one allows comments. */
const json: Load = async () => {
  const { json } = await import("@codemirror/legacy-modes/mode/javascript");
  return StreamLanguage.define({ ...json, tokenTable: { property: tags.propertyName } });
};

/** Files that CodeMirror's own list misses or gets wrong. The table is in `docs/SPEC.md`. */
const OWN_RULES: [RegExp, Load][] = [
  [/\.jsonc$/, json],
  [/^(?!nginx|extensions\.conf$).*\.conf$/, known("Properties files")],
  [/\.(?:cfg|reg)$/, known("Properties files")],
  [/^\.env(?:\..+)?$|\.env$|^\.editorconfig$/, known("Properties files")],
  [/\.svelte$/, known("HTML")],
  [/^\.(?:bashrc|bash_profile|profile)$/, known("Shell")],
  [/\.(?:bat|cmd)$/, async () => (await import("./smallLanguages")).batch],
  [/^(?:gnu)?makefile$|\.mk$/, async () => (await import("./smallLanguages")).makefile],
];

/** How to load the language of a file with this name, or `null` for plain text. */
export function languageOf(fileName: string): Load | null {
  const lowerCase = fileName.toLowerCase();
  for (const [pattern, load] of OWN_RULES) {
    if (pattern.test(lowerCase)) return load;
  }
  const description =
    LanguageDescription.matchFilename(languages, fileName) ??
    LanguageDescription.matchFilename(languages, lowerCase);
  return description ? async () => (await description.load()).language : null;
}
