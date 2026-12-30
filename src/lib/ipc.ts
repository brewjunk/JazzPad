/** The text of a file, with its own line endings and without its byte order mark. */
export interface FileContents {
  text: string;
  bom: boolean;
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
  /** Fails in the same way. The file is then unchanged. */
  saveFile(path: string, contents: FileContents): Promise<void>;
  /** The same answer for every path that leads to the same file. It need not exist. */
  identifyFile(path: string): Promise<string>;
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
