import { type Ipc, NEW_FILE_FORMAT, type Theme } from "./ipc";
import { OpenFile, type Place } from "./openFile.svelte";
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
  /** Shown as a list below the text. */
  items?: string[];
  choices: Choice[];
  answer: (label: string) => void;
}

const OK: Choice[] = [{ label: "OK", isDefault: true, isCancel: true }];

/** The open files, and everything that can happen to them. */
export class Workspace {
  /** In the order of their tabs. There is always at least one. */
  files = $state.raw([new OpenFile(null)]);
  /** The one on screen. */
  file = $state.raw(this.files[0]);
  question = $state.raw<Question | null>(null);
  #busy = false;

  constructor(private readonly ipc: Ipc) {}

  newFile = () => this.#add(this.#untitled());

  open = () =>
    this.#oneAtATime(async () => {
      await this.#open(await this.ipc.pickFilesToOpen());
    });

  save = () => this.#oneAtATime(() => this.#save(this.file, this.file.place));

  saveAs = () => this.#oneAtATime(() => this.#save(this.file, null));

  select = (file: OpenFile) => {
    this.file = file;
    // It may have been on screen already, while the click took the focus.
    file.focus();
  };

  /** Goes `step` tabs to the right, and round at the ends. */
  selectNext = (step: 1 | -1) => {
    const { length } = this.files;
    this.file = this.files[(this.files.indexOf(this.file) + step + length) % length];
  };

  close = (file: OpenFile) =>
    this.#oneAtATime(async () => {
      if (!(await this.#mayLose(file))) return;
      const index = this.files.indexOf(file);
      const left = this.files.filter((other) => other !== file);
      this.files = left.length > 0 ? left : [this.#untitled(left)];
      if (this.file === file) this.file = this.files[Math.min(index, this.files.length - 1)];
    });

  /** Whether the window may close now. */
  mayClose = async (): Promise<boolean> =>
    (await this.#oneAtATime(() => this.#mayLoseAll())) ?? false;

  setTheme = (theme: Theme) =>
    this.#oneAtATime(async () => {
      try {
        await this.ipc.setTheme(theme);
      } catch (error) {
        await this.#ask("Could not remember the theme", reasonOf(error), OK);
      }
    });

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

  #untitled(besides = this.files): OpenFile {
    const taken = besides.filter(({ place }) => place === null).map(({ number }) => number);
    let number = 1;
    while (taken.includes(number)) number += 1;
    return new OpenFile(null, undefined, number);
  }

  /** Shows `file` in a tab of its own, at the end. */
  #add(file: OpenFile) {
    this.files = [...this.files, file];
    this.file = file;
  }

  #fileWith(id: string): OpenFile | undefined {
    return this.files.find(({ place }) => place?.id === id);
  }

  /** Opens each path in a tab, and shows the last one. */
  async #open(paths: string[]) {
    const failures: { name: string; reason: string }[] = [];
    for (const path of paths) {
      try {
        const id = await this.ipc.identifyFile(path);
        const already = this.#fileWith(id);
        if (already) {
          this.file = already;
          continue;
        }
        const opened = new OpenFile({ path, id }, await this.ipc.openFile(path));
        // Looked at only now, because the user may have typed while the file was being read.
        const { file } = this;
        if (file.isBlank) {
          this.files = this.files.map((other) => (other === file ? opened : other));
          this.file = opened;
        } else this.#add(opened);
      } catch (error) {
        failures.push({ name: fileName(path), reason: reasonOf(error) });
      }
    }
    if (failures.length === 1) {
      const [{ name, reason }] = failures;
      await this.#ask(`Could not open ${name}`, reason, OK);
    } else if (failures.length > 1) {
      const items = failures.map(({ name, reason }) => `${name}: ${reason}`);
      await this.#ask(`Could not open ${failures.length} files`, "", OK, items);
    }
  }

  async #mayLose(file: OpenFile): Promise<boolean> {
    if (!file.modified) return true;
    this.file = file;
    const answer = await this.#ask(
      `Save changes to ${file.name}?`,
      "You have changed this file since it was last saved.",
      [
        { label: "Don't save" },
        { label: "Cancel", isCancel: true },
        { label: "Save", isDefault: true },
      ],
    );
    if (answer === "Don't save") return true;
    // The user may have typed on while the file was being saved.
    return answer === "Save" && (await this.#save(file, file.place)) && !file.modified;
  }

  async #mayLoseAll(): Promise<boolean> {
    const unsaved = this.files.filter(({ modified }) => modified);
    if (unsaved.length === 0) return true;
    const answer = await this.#ask(
      "Save your changes before closing?",
      unsaved.length === 1 ? "This file has unsaved changes:" : "These files have unsaved changes:",
      [
        { label: "Don't save" },
        { label: "Cancel", isCancel: true },
        { label: "Save all", isDefault: true },
      ],
      unsaved.map(({ place, name }) => place?.path ?? name),
    );
    if (answer === "Don't save") return true;
    if (answer === "Cancel") return false;
    for (const file of unsaved) {
      // So that the user sees which file a question is about.
      this.file = file;
      if (!(await this.#save(file, file.place))) return false;
    }
    return !this.files.some(({ modified }) => modified);
  }

  /** Saves to `place`, or asks for one if it is `null`. Answers whether the file was saved. */
  async #save(file: OpenFile, place: Place | null): Promise<boolean> {
    let { format } = file;
    for (;;) {
      let title = `Could not save ${file.name}`;
      try {
        if (!place) {
          const path = await this.ipc.pickFileToSave(file.place?.path ?? `${file.name}.txt`);
          if (path === null) return false;
          place = { path, id: await this.ipc.identifyFile(path) };
          const other = this.#fileWith(place.id);
          if (other && other !== file) {
            title = `${other.name} is open in another tab`;
            throw new Error("Close that tab first, or save under another name.");
          }
        }
        const { version, contents } = file;
        const misfit = await this.ipc.saveFile(place.path, { ...contents, format });
        if (misfit === null) {
          file.markSaved(place, version, format);
          return true;
        }
        // Only Windows-1252 lacks characters.
        const answer = await this.#ask(
          `Convert ${file.name} to UTF-8?`,
          `Its encoding, Windows-1252, does not have the character “${misfit}”. UTF-8 has them all, but some older programs cannot read it.`,
          [
            { label: "Cancel", isCancel: true },
            { label: "Convert and save", isDefault: true },
          ],
        );
        if (answer === "Cancel") return false;
        format = NEW_FILE_FORMAT;
      } catch (error) {
        const answer = await this.#ask(title, reasonOf(error), [
          { label: "Cancel", isCancel: true },
          { label: "Save as…", isDefault: true },
        ]);
        if (answer === "Cancel") return false;
        place = null;
      }
    }
  }

  #ask(title: string, text: string, choices: Choice[], items?: string[]): Promise<string> {
    return new Promise((resolve) => {
      this.question = {
        title,
        text,
        items,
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
