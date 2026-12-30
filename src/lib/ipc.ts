/** The text of a file, with its own line endings and without its byte order mark. */
export interface FileContents {
  text: string;
  bom: boolean;
}

/** Everything the window needs from outside: the file engine, and Windows itself. */
export interface Ipc {
  /** The path the user picked, or `null` if they cancelled. */
  pickFileToOpen(): Promise<string | null>;
  pickFileToSave(suggestedPath: string): Promise<string | null>;
  /** Fails with an `Error` whose message is meant for the user. */
  openFile(path: string): Promise<FileContents>;
  /** Fails in the same way. The file is then unchanged. */
  saveFile(path: string, contents: FileContents): Promise<void>;
  setTitle(title: string): void;
  /** The window closes only if `mayClose` answers `true`. */
  onCloseRequested(mayClose: () => Promise<boolean>): void;
}
