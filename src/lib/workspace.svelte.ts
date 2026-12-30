import type { Ipc } from "./ipc";
import { OpenFile } from "./openFile.svelte";
import { fileName } from "./paths";

export interface Choice {
  label: string;
  /** What Enter does. */
  isDefault?: boolean;
  /** What Esc does. */
  isCancel?: boolean;
}

export interface Question {
  title: string;
  text: string;
  choices: Choice[];
  answer: (label: string) => void;
}

/** The open file, and everything that can happen to it. */
export class Workspace {
  file = $state.raw(new OpenFile());
  question = $state.raw<Question | null>(null);
  #busy = false;

  constructor(private readonly ipc: Ipc) {}

  newFile = () =>
    this.#oneAtATime(async () => {
      if (await this.#mayLoseFile()) this.file = new OpenFile();
    });

  open = () =>
    this.#oneAtATime(async () => {
      if (!(await this.#mayLoseFile())) return;
      const path = await this.ipc.pickFileToOpen();
      if (path === null) return;
      const before = this.file.version.doc;
      try {
        const opened = new OpenFile(path, await this.ipc.openFile(path));
        // The user may have typed on while the file was being read.
        if (this.file.version.doc === before || (await this.#mayLoseFile())) this.file = opened;
      } catch (error) {
        await this.#ask(`Could not open ${fileName(path)}`, reasonOf(error), [
          { label: "OK", isDefault: true, isCancel: true },
        ]);
      }
    });

  save = () => this.#oneAtATime(() => this.#save(this.file.path));

  saveAs = () => this.#oneAtATime(() => this.#save(null));

  /** Whether the window may close now. */
  mayClose = async (): Promise<boolean> =>
    (await this.#oneAtATime(() => this.#mayLoseFile())) ?? false;

  /** Ignores a command while another one waits for an answer or for the disk. */
  async #oneAtATime<T>(command: () => Promise<T>): Promise<T | undefined> {
    if (this.#busy) return undefined;
    this.#busy = true;
    try {
      return await command();
    } finally {
      this.#busy = false;
    }
  }

  async #mayLoseFile(): Promise<boolean> {
    if (!this.file.modified) return true;
    const answer = await this.#ask(
      `Save changes to ${this.file.name}?`,
      "You have changed this file since it was last saved.",
      [
        { label: "Don't save" },
        { label: "Cancel", isCancel: true },
        { label: "Save", isDefault: true },
      ],
    );
    if (answer === "Don't save") return true;
    // The user may have typed on while the file was being saved.
    return answer === "Save" && (await this.#save(this.file.path)) && !this.file.modified;
  }

  /** Saves to `path`, or asks for one if it is `null`. Answers whether the file was saved. */
  async #save(path: string | null): Promise<boolean> {
    const { file } = this;
    for (;;) {
      path ??= await this.ipc.pickFileToSave(file.path ?? "Untitled.txt");
      if (path === null) return false;
      const { version, contents } = file;
      try {
        await this.ipc.saveFile(path, contents);
        file.markSaved(path, version);
        return true;
      } catch (error) {
        const answer = await this.#ask(`Could not save ${file.name}`, reasonOf(error), [
          { label: "Cancel", isCancel: true },
          { label: "Save as…", isDefault: true },
        ]);
        if (answer === "Cancel") return false;
        path = null;
      }
    }
  }

  #ask(title: string, text: string, choices: Choice[]): Promise<string> {
    return new Promise((resolve) => {
      this.question = {
        title,
        text,
        choices,
        answer: (label) => {
          this.question = null;
          resolve(label);
        },
      };
    });
  }
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
