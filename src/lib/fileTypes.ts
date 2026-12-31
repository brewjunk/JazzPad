import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { languageOf, type NamedLanguage } from "./languages";

/** An entry in the list of the save dialog. Windows adds the first extension to the name. */
export interface FileType {
  name: string;
  extensions: string[];
}

/** With no extension as the first one. Otherwise Windows adds that of the type picked before. */
const ALL: FileType = { name: "All files", extensions: ["", "*"] };

const type = (name: string, ...extensions: string[]): FileType => ({ name, extensions });

/** Text comes first, as the type of a new file. */
const TYPES: FileType[] = [
  type("Text", "txt"),
  type("Batch", "bat"),
  type("C", "c"),
  type("C header", "h"),
  type("C#", "cs"),
  type("C++", "cpp"),
  type("C++ header", "hpp"),
  type("Command script", "cmd"),
  type("Config (cfg)", "cfg"),
  type("Config (conf)", "conf"),
  type("CSS", "css"),
  type("CSV", "csv"),
  type("Environment", "env"),
  type("Go", "go"),
  type("HTML", "html", "htm"),
  type("INI", "ini"),
  type("Java", "java"),
  type("JavaScript", "js"),
  type("JavaScript module", "mjs"),
  type("JSON", "json"),
  type("JSON with comments", "jsonc"),
  type("JSX", "jsx"),
  type("Kotlin", "kt"),
  type("Log", "log"),
  type("Lua", "lua"),
  type("Markdown", "md"),
  type("PHP", "php"),
  type("PowerShell", "ps1"),
  type("PowerShell module", "psm1"),
  type("Python", "py"),
  type("Registry", "reg"),
  type("Ruby", "rb"),
  type("Rust", "rs"),
  type("SCSS", "scss"),
  type("Shell script", "sh"),
  type("SQL", "sql"),
  type("Svelte", "svelte"),
  type("SVG", "svg"),
  type("TOML", "toml"),
  type("TSX", "tsx"),
  type("TypeScript", "ts"),
  type("VBScript", "vbs"),
  type("Vue", "vue"),
  type("XML", "xml"),
  type("YAML", "yaml", "yml"),
];

/** The types to save as. The one that fits comes first, because the dialog starts with that. */
export function fileTypesFor(name: string | null, language: NamedLanguage | null): FileType[] {
  const first = name === null ? typeOfLanguage(language) : typeOfName(name);
  return [first, ...[...TYPES, ALL].filter((other) => other !== first)];
}

function typeOfName(name: string): FileType {
  const extension = /\.([^.]+)$/.exec(name)?.[1].toLowerCase();
  if (!extension) return ALL;
  return (
    TYPES.find(({ extensions }) => extensions.includes(extension)) ??
    type(extension.toUpperCase(), extension)
  );
}

function typeOfLanguage(language: NamedLanguage | null): FileType {
  if (!language) return TYPES[0];
  const known = TYPES.find(({ extensions }) => languageOf(`a.${extensions[0]}`)?.name === language.name);
  if (known) return known;
  const extension = LanguageDescription.matchLanguageName(languages, language.name, false)?.extensions[0];
  // Some languages go by the whole name, such as Makefile.
  return extension ? type(language.name, extension) : ALL;
}
