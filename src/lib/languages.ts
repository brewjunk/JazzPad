import { type Language, LanguageDescription, StreamLanguage } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { tags } from "@lezer/highlight";

export interface NamedLanguage {
  name: string;
  load: () => Promise<Language>;
}

const fromCodeMirror: NamedLanguage[] = languages.map((description) => ({
  name: description.name,
  // Only the language: the rest of the support adds completion and closes tags by itself.
  load: async () => (await description.load()).language,
}));

function known(name: string): NamedLanguage {
  const language = fromCodeMirror.find((language) => language.name === name);
  if (!language) throw new Error(`CodeMirror has no language called ${name}`);
  return language;
}

/** Unlike CodeMirror's usual JSON, this one allows comments. */
const jsonWithComments: NamedLanguage = {
  name: "JSON with comments",
  load: async () => {
    const { json } = await import("@codemirror/legacy-modes/mode/javascript");
    return StreamLanguage.define({ ...json, tokenTable: { property: tags.propertyName } });
  },
};

const batch: NamedLanguage = {
  name: "Batch",
  load: async () => (await import("./smallLanguages")).batch,
};

const makefile: NamedLanguage = {
  name: "Makefile",
  load: async () => (await import("./smallLanguages")).makefile,
};

/** Every language there is, in alphabetical order. */
export const LANGUAGES: NamedLanguage[] = [
  ...fromCodeMirror,
  jsonWithComments,
  batch,
  makefile,
].sort((a, b) => a.name.localeCompare(b.name, "en"));

/** Files that CodeMirror's own list misses or gets wrong. The table is in `docs/SPEC.md`. */
const OWN_RULES: [RegExp, NamedLanguage][] = [
  [/\.jsonc$/, jsonWithComments],
  [/^(?!nginx).*\.conf$/, known("Properties files")],
  [/\.(?:cfg|reg)$/, known("Properties files")],
  [/^\.env(?:\..+)?$|\.env$|^\.editorconfig$/, known("Properties files")],
  [/\.svelte$/, known("HTML")],
  [/^\.(?:bashrc|bash_profile|profile)$/, known("Shell")],
  [/\.(?:bat|cmd)$/, batch],
  [/^(?:gnu)?makefile$|\.mk$/, makefile],
];

/** The language of a file with this name, or `null` for plain text. */
export function languageOf(fileName: string): NamedLanguage | null {
  const lowerCase = fileName.toLowerCase();
  for (const [pattern, language] of OWN_RULES) {
    if (pattern.test(lowerCase)) return language;
  }
  const description =
    LanguageDescription.matchFilename(languages, fileName) ??
    LanguageDescription.matchFilename(languages, lowerCase);
  return description ? known(description.name) : null;
}
