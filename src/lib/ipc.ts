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

/** The open tabs, without files that were never saved. */
export interface Tabs {
  paths: string[];
  /** Which of the paths was on screen. `null` for a file that was never saved. */
  active: number | null;
}

export type Theme = "light" | "dark";

/** Everything the window needs from outside: the file engine, and Windows itself. */
export interface Ipc {
  /** The paths the user picked: none if they cancelled. */
  pickFilesToOpen(): Promise<string[]>;
  /** The path the user picked, or `null` if they cancelled. */
  pickFileToSave(suggestedPath: string): Promise<string | null>;
  /** Fails with an `Error` whose message is meant for the user. */
  openFile(path: string): Promise<FileContents>;
  /**
   * Answers `null` once the file is saved, or the first character that its encoding does not have.
   * Fails in the same way as opening. If it is not saved, the file is unchanged.
   */
  saveFile(path: string, contents: FileContents): Promise<string | null>;
  /** The same answer for every path that leads to the same file. It need not exist. */
  identifyFile(path: string): Promise<string>;
  /** The tabs of last time, as `rememberTabs` got them. */
  lastTabs(): Promise<Tabs>;
  rememberTabs(tabs: Tabs): Promise<void>;
  /** Files dropped on the window, or given to JazzPad by Explorer or the command line. */
  onFilesArrive(open: (paths: string[]) => void): void;
  setTitle(title: string): void;
  /** Changes what `prefers-color-scheme` says, and remembers it for the next start. */
  setTheme(theme: Theme): Promise<void>;
  minimizeWindow(): void;
  toggleMaximizeWindow(): void;
  /** Asks to close, like Alt+F4 does. */
  closeWindow(): void;
  /** The window closes only if `mayClose` answers `true`. */
  onCloseRequested(mayClose: () => Promise<boolean>): void;
}
