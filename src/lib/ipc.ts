import type { FileType } from "./fileTypes";

export type Encoding = "utf-8" | "utf-16le" | "utf-16be" | "windows-1252";

/** How a text is written to disk. */
export interface FileFormat {
  encoding: Encoding;
  /** Whether it starts with a byte order mark. */
  bom: boolean;
}

const ENCODING_NAMES: Record<Encoding, string> = {
  "utf-8": "UTF-8",
  "utf-16le": "UTF-16 LE",
  "utf-16be": "UTF-16 BE",
  "windows-1252": "Windows-1252",
};

/** For the user. */
export function nameOfFormat({ encoding, bom }: FileFormat): string {
  return ENCODING_NAMES[encoding] + (bom ? " with BOM" : "");
}

export const NEW_FILE_FORMAT: FileFormat = { encoding: "utf-8", bom: false };

/** The text of a file, with its own line endings and without its byte order mark. */
export interface FileContents {
  text: string;
  format: FileFormat;
}

/** What a file on disk held at some moment. Only the file engine looks inside. */
export interface FileVersion {
  modified: string;
  length: number;
  hash: string;
}

export interface OpenedFile extends FileContents {
  version: FileVersion;
}

/** Only `saved` has changed the file. */
export type SaveOutcome =
  | { state: "saved"; version: FileVersion }
  /** The first character that the encoding does not have. */
  | { state: "misfit"; character: string }
  /** The file on disk is not the one that was seen last. */
  | { state: "changed" };

/** What became of a file since a version of it was seen. */
export type FileCheck =
  | { state: "same" | "changed"; version: FileVersion }
  /** `unknown` for example while another program has it open. */
  | { state: "missing" | "unknown" };

/** Everything about a recovery copy but its text. */
export interface RecoveryCopy {
  id: string;
  /** `null` for a file that was never saved. */
  path: string | null;
  format: FileFormat;
  /** The version of the file that the text is based on. */
  seen: FileVersion | null;
}

/** The open tabs, without files that were never saved. */
export interface Tabs {
  paths: string[];
  /** Which of the paths was on screen. `null` for a file that was never saved. */
  active: number | null;
}

export type Theme = "light" | "dark";

/** JazzPad's own pages on GitHub. */
export type WebPage = "repository" | "issues";

/** A mistake in a text, from where to where it is. */
export interface Problem {
  from: number;
  to: number;
  message: string;
}

/** Programs on this PC that can check a text. */
export type SyntaxTool = "python" | "powershell";

/** Everything the window needs from outside: the file engine, and Windows itself. */
export interface Ipc {
  /** The paths the user picked: none if they cancelled. */
  pickFilesToOpen(): Promise<string[]>;
  /** The path the user picked, or `null` if they cancelled. */
  pickFileToSave(suggestedPath: string, types: FileType[]): Promise<string | null>;
  /** Fails with an `Error` whose message is meant for the user. */
  openFile(path: string): Promise<OpenedFile>;
  /**
   * Fails in the same way as opening. With `seen`, only that version of the file is replaced.
   */
  saveFile(path: string, contents: FileContents, seen: FileVersion | null): Promise<SaveOutcome>;
  /** Leaves the file alone if anything is in it. */
  removeEmptyFile(path: string): Promise<void>;
  /** One answer for each file, in the same order. */
  checkFiles(files: { path: string; version: FileVersion }[]): Promise<FileCheck[]>;
  /** The same answer for every path that leads to the same file. It need not exist. */
  identifyFile(path: string): Promise<string>;
  /** The tabs of last time, as `rememberTabs` got them. */
  lastTabs(): Promise<Tabs>;
  rememberTabs(tabs: Tabs): Promise<void>;
  /**
   * Stores unsaved text for the start after a crash. It is UTF-8 in parts, which are only made one
   * after the other, so that the user can type on meanwhile.
   */
  storeCopy(copy: RecoveryCopy, parts: Iterable<Uint8Array>): Promise<void>;
  /** The copies that no earlier JazzPad discarded, and the paths of damaged ones. */
  lastCopies(): Promise<{ usable: RecoveryCopy[]; damaged: string[] }>;
  loadCopy(id: string): Promise<string>;
  discardCopies(ids: string[]): Promise<void>;
  /** Files dropped on the window, or given to JazzPad by Explorer or the command line. */
  onFilesArrive(open: (paths: string[]) => void): void;
  setTitle(title: string): void;
  /** Changes what `prefers-color-scheme` says, and remembers it for the next start. */
  setTheme(theme: Theme): Promise<void>;
  /** Takes every file type that Windows lets a program take. `left` still open with another one. */
  makeDefault(): Promise<{ total: number; left: string[] }>;
  /** Opens the page of Windows settings where the user can make JazzPad the default app. */
  openDefaultApps(): Promise<void>;
  /** Opens the page in the browser. */
  openWebPage(page: WebPage): Promise<void>;
  /** The program only reads the text. `null` if it is not on this PC or gives no answer. */
  checkSyntax(tool: SyntaxTool, text: string): Promise<Problem[] | null>;
  minimizeWindow(): void;
  toggleMaximizeWindow(): void;
  /** Asks to close, like Alt+F4 does. */
  closeWindow(): void;
  /** The window closes only if `mayClose` answers `true`. */
  onCloseRequested(mayClose: () => Promise<boolean>): void;
}
