/** The text of a file, with its own line endings and without its byte order mark. */
export interface FileContents {
  text: string;
  bom: boolean;
}

export type FileErrorKind = "notUtf8" | "readOnly" | "other";

/** Why the file engine could not open or save a file. The message is meant for the user. */
export class FileError extends Error {
  constructor(
    readonly kind: FileErrorKind,
    message: string,
  ) {
    super(message);
  }
}

/** Everything the window needs from outside: the file engine, and Windows itself. */
export interface Ipc {
  /** The path the user picked, or `null` if they cancelled. */
  pickFileToOpen(): Promise<string | null>;
  pickFileToSave(suggestedPath: string): Promise<string | null>;
  /** Fails with a `FileError`. */
  openFile(path: string): Promise<FileContents>;
  /** Fails with a `FileError`. The file is then unchanged. */
  saveFile(path: string, contents: FileContents): Promise<void>;
  setTitle(title: string): void;
  /** The window closes only if `mayClose` answers `true`. */
  onCloseRequested(mayClose: () => Promise<boolean>): void;
}
