import type { FileVersion, Ipc } from "./ipc";
import { encodeText, type Version } from "./lineEndings";
import type { OpenFile, Place } from "./openFile.svelte";

/** How long the user must have stopped typing, in milliseconds. */
const PAUSE = 1000;
/** A longer text waits longer, because copying it is more work: 10 MB make it 2 seconds. */
const CHARACTERS_PER_MS = 5000;
/** Someone who never stops typing gets a copy this often. */
const LONGEST_WAIT = 10_000;

/** What a copy was made of. */
interface Copied {
  version: Version;
  place: Place | null;
  onDisk: FileVersion | null;
}

/** Keeps a copy of all unsaved text for the start after a crash. */
export class Recovery {
  #copied = new Map<OpenFile, Copied>();
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** When the oldest change happened that has no copy yet. */
  #waitingSince: number | null = null;
  #working = Promise.resolve();
  #finished = false;

  constructor(
    private readonly ipc: Ipc,
    private readonly files: () => OpenFile[],
  ) {}

  /** To be called whenever a text, or whether it is saved, may have changed. */
  noteChange = () => {
    if (this.#finished) return;
    clearTimeout(this.#timer);
    if (this.#outdated().length > 0) void this.update();
    const pending = this.files().filter((file) => this.#needsCopy(file));
    if (pending.length === 0) {
      this.#waitingSince = null;
      return;
    }
    this.#waitingSince ??= Date.now();
    const longest = Math.max(...pending.map(({ version }) => version.doc.length));
    const pause = Math.max(PAUSE, longest / CHARACTERS_PER_MS);
    const left = this.#waitingSince + Math.max(LONGEST_WAIT, pause) - Date.now();
    this.#timer = setTimeout(this.update, Math.max(0, Math.min(pause, left)));
  };

  /** Makes the copies fit the files now, one after the other. */
  update = (): Promise<void> => {
    this.#waitingSince = null;
    this.#working = this.#working.then(async () => {
      try {
        const outdated = this.#outdated();
        if (outdated.length > 0) {
          await this.ipc.discardCopies(outdated.map(({ id }) => id));
          for (const file of outdated) this.#copied.delete(file);
        }
        for (const file of this.files()) {
          if (this.#finished) return;
          if (this.#needsCopy(file)) await this.#copy(file);
        }
      } catch {
        // Nothing the user could do about it. The next change tries again.
      }
    });
    return this.#working;
  };

  /** The user has saved or given up everything, so nothing is left to recover. */
  finish = async (): Promise<void> => {
    this.#finished = true;
    clearTimeout(this.#timer);
    await this.#working;
    // A copy that stays is offered needlessly, but that must not keep the window open.
    await this.ipc.discardCopies([...this.#copied.keys()].map(({ id }) => id)).catch(() => {});
  };

  async #copy(file: OpenFile) {
    const { version, place, onDisk, format, id } = file;
    const text = await encodeText(version);
    await this.ipc.storeCopy({ id, path: place?.path ?? null, format, seen: onDisk }, text);
    this.#copied.set(file, { version, place, onDisk });
  }

  #needsCopy(file: OpenFile): boolean {
    if (!file.modified) return false;
    const copied = this.#copied.get(file);
    const { version, place, onDisk } = file;
    return !(
      copied &&
      copied.version.doc === version.doc &&
      copied.version.endings === version.endings &&
      copied.place === place &&
      copied.onDisk === onDisk
    );
  }

  /** The files with a copy that they no longer need. */
  #outdated(): OpenFile[] {
    const files = this.files();
    return [...this.#copied.keys()].filter((file) => !file.modified || !files.includes(file));
  }
}
