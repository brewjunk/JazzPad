import type { Comparison } from "./comparison";
import { fileTypesFor } from "./fileTypes";
import { type FileCheck, type Ipc, NEW_FILE_FORMAT, type RecoveryCopy, type Tabs, type Theme, type WebPage } from "./ipc";
import { OpenFile, type Place } from "./openFile.svelte";
import { fileName } from "./paths";
import { Recovery } from "./recovery";
import { queryOf, type Search } from "./search";
import { canCheck, checkSyntax, tidyJson } from "./syntaxCheck";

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

/** What lies over the top right corner of the editor. */
export type Bar = "line" | "find" | "replace";

const ZOOM_STEPS = [50, 60, 70, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300];

/** How long opening may take before the user is told, in milliseconds. */
const SLOW = 1000;

/** The open files, and everything that can happen to them. */
export class Workspace {
  /** In the order of their tabs. There is always at least one. */
  files = $state.raw([new OpenFile(null)]);
  #file = $state.raw(this.files[0]);
  /** The tabs in Diff mode, which lies over the editor. */
  diff = $state.raw<Comparison | null>(null);
  /** Whether the user is choosing the tabs for it. */
  isPickingDiff = $state(false);
  question = $state.raw<Question | null>(null);
  /** Something to know that needs no answer. */
  notice = $state.raw<string | null>(null);
  bar = $state<Bar | null>(null);
  /** Goes up each time the user asks for a bar, also for the one that is open. */
  barOpened = $state(0);
  search = $state.raw<Search>({
    text: "",
    replacement: "",
    matchCase: false,
    wholeWord: false,
    regexp: false,
  });
  /** The size of the text, in percent. */
  zoom = $state(100);
  /** The name of a file that takes long to open. */
  opening = $state.raw<string | null>(null);
  /** What to reopen next time. */
  readonly tabs: Tabs = $derived.by(() => {
    const saved = this.files.filter(({ place }) => place !== null);
    const active = saved.indexOf(this.file);
    return {
      paths: saved.map(({ place }) => (place as Place).path),
      active: active < 0 ? null : active,
    };
  });
  #busy = false;
  #checking = false;
  #started = false;
  #starting: Promise<void> | undefined;
  /** Files from outside that wait until another command is done. */
  #arrived: string[] = [];
  #remembering = Promise.resolve();

  readonly recovery: Recovery;

  constructor(private readonly ipc: Ipc) {
    this.recovery = new Recovery(ipc, () => this.files);
  }

  /** The one on screen, or below Diff mode. */
  get file(): OpenFile {
    return this.#file;
  }

  /** Whatever brings a file on screen also ends Diff mode. */
  set file(file: OpenFile) {
    this.#file = file;
    this.diff = null;
  }

  /** Brings back the tabs of last time. Files that arrive meanwhile open after them, in front. */
  start = () => {
    this.#starting = this.#oneAtATime(async () => {
      // Without the last tabs JazzPad still works, with an empty document.
      const tabs = await this.ipc.lastTabs().catch(() => null);
      if (tabs) await this.#reopen(tabs);
      this.#started = true;
      // Some of them may be gone.
      void this.rememberTabs();
      await this.#offerCopies();
    });
    // Recovered text may be based on a version that is not on disk any more.
    void this.#starting.then(this.checkFiles);
  };

  openArrived = (paths: string[]) => {
    this.#arrived.push(...paths);
    void this.#openArrived();
  };

  /** Stores `tabs`, one write after the other. */
  rememberTabs = (): Promise<void> => {
    // Before that, the stored tabs are still needed.
    if (!this.#started) return Promise.resolve();
    this.#remembering = this.#remembering
      .then(() => this.ipc.rememberTabs(this.tabs))
      // Not worth a message: only the next start is a little less convenient.
      .catch(() => {});
    return this.#remembering;
  };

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
      if (this.diff?.left === file || this.diff?.right === file) this.diff = null;
      const index = this.files.indexOf(file);
      const left = this.files.filter((other) => other !== file);
      this.files = left.length > 0 ? left : [this.#untitled(left)];
      if (this.file === file) this.file = this.files[Math.min(index, this.files.length - 1)];
    });

  closeAll = () =>
    this.#oneAtATime(async () => {
      if (!(await this.#mayLoseAll())) return;
      this.files = [this.#untitled([])];
      this.file = this.files[0];
    });

  openBar = (bar: Bar) => {
    const text = bar === "line" ? null : this.file.textToFind;
    if (text !== null && !this.search.regexp) this.search = { ...this.search, text };
    this.bar = bar;
    this.barOpened += 1;
  };

  /** Works without the find bar too, once there is something to look for. */
  findNext = (step: 1 | -1) => {
    const query = queryOf(this.search);
    if (!query.valid) this.openBar("find");
    else if (step === 1) this.file.findNext(query);
    else this.file.findPrevious(query);
  };

  closeBar = () => {
    this.bar = null;
    this.file.focus();
  };

  toggleDiff = () => {
    if (this.diff) this.leaveDiff();
    else this.isPickingDiff = !this.isPickingDiff && this.files.length > 1;
  };

  compare = (left: OpenFile, right: OpenFile) => {
    this.isPickingDiff = false;
    this.bar = null;
    this.diff = { left, right };
  };

  leaveDiff = () => {
    this.diff = null;
  };

  /** Looks for mistakes in the syntax of the tab on screen, without changing anything. */
  checkSyntax = async () => {
    const { file } = this;
    if (file.isChecking || !canCheck(file.language, file.name)) return;
    file.isChecking = true;
    try {
      for (;;) {
        const { language } = file;
        const { doc } = file.version;
        const result = await checkSyntax(doc.toString(), language, file.name, this.ipc.checkSyntax);
        // The user may have typed on, or picked another language.
        if (file.version.doc !== doc || file.language !== language) continue;
        file.showCheck(doc, result);
        return;
      }
    } catch (error) {
      this.#tell(`${file.name} could not be checked: ${reasonOf(error)}`);
    } finally {
      file.isChecking = false;
    }
  };

  /** Indents a JSON file anew. One with mistakes stays as it is, and shows them instead. */
  tidyUp = async () => {
    const { file } = this;
    const { doc } = file.version;
    const text = await tidyJson(doc.toString(), file.language, file.name, file.indent);
    if (file.version.doc !== doc) return;
    if (text === null) await this.checkSyntax();
    else file.rewrite(text);
  };

  /** One step larger or smaller. */
  changeZoom = (step: 1 | -1) => {
    this.zoom = ZOOM_STEPS[ZOOM_STEPS.indexOf(this.zoom) + step] ?? this.zoom;
  };

  resetZoom = () => {
    this.zoom = 100;
  };

  /** Looks for changes by other programs. */
  checkFiles = async () => {
    if (this.#checking || this.#busy || !this.#started) return;
    this.#checking = true;
    try {
      const seen = this.files.flatMap((file) =>
        file.place && file.onDisk ? [{ file, path: file.place.path, version: file.onDisk }] : [],
      );
      if (seen.length === 0) return;
      const checks = await this.ipc.checkFiles(seen.map(({ path, version }) => ({ path, version })));
      const news = seen.flatMap(({ file, version }, index) => {
        const check = checks[index];
        // It may have been saved or closed meanwhile.
        if (file.onDisk !== version || !this.files.includes(file)) return [];
        if (check.state !== "same") return [{ file, version, check }];
        file.onDisk = check.version;
        file.isMissing = false;
        return [];
      });
      if (news.length === 0) return;
      await this.#oneAtATime(async () => {
        for (const { file, version, check } of news) {
          if (file.onDisk === version && this.files.includes(file)) await this.#follow(file, check);
        }
      });
    } catch {
      // The next check may work.
    } finally {
      this.#checking = false;
    }
  };

  /** Closes the window after asking. Unsaved files have a question of their own, which is enough. */
  closeApp = async () => {
    if (!this.files.some(({ modified }) => modified)) {
      const answer = await this.#oneAtATime(() =>
        this.#ask("Close JazzPad?", "Your saved files open again next time.", [
          { label: "Cancel", isCancel: true },
          { label: "Close JazzPad", isDefault: true },
        ]),
      );
      if (answer !== "Close JazzPad") return;
    }
    this.ipc.closeWindow();
  };

  /** Whether the window may close now. */
  mayClose = async (): Promise<boolean> => {
    // A slow network drive must not hold the window open while the last tabs come back.
    const isAllSaved = !this.files.some(({ modified }) => modified);
    if (!this.#started && isAllSaved) return true;
    if (this.opening !== null && isAllSaved) {
      await Promise.all([this.rememberTabs(), this.recovery.finish()]);
      return true;
    }
    await this.#starting;
    const mayClose = (await this.#oneAtATime(() => this.#mayLoseAll())) ?? false;
    if (mayClose) await Promise.all([this.rememberTabs(), this.recovery.finish()]);
    return mayClose;
  };

  setTheme = (theme: Theme) =>
    this.#oneAtATime(async () => {
      try {
        await this.ipc.setTheme(theme);
      } catch (error) {
        await this.#ask("Could not remember the theme", reasonOf(error), OK);
      }
    });

  makeDefault = () =>
    this.#outside("Could not make JazzPad the default", async () => {
      const { total, left } = await this.ipc.makeDefault();
      if (left.length === 0) {
        await this.#ask("JazzPad is the default", `It opens all ${total} of its file types.`, OK);
        return;
      }
      const answer = await this.#ask(
        `JazzPad opens ${total - left.length} of its ${total} file types`,
        "Another program was chosen for the types below, and only you can change that. Windows settings can open on JazzPad's page: click each of these there and choose JazzPad.",
        [
          { label: "Not now", isCancel: true },
          { label: "Open settings", isDefault: true },
        ],
        [left.join("  ")],
      );
      if (answer === "Open settings") await this.ipc.openDefaultApps();
    });

  openWebPage = (page: WebPage) =>
    this.#outside("Could not open the web page", () => this.ipc.openWebPage(page));

  #outside(failure: string, open: () => Promise<void>) {
    return this.#oneAtATime(async () => {
      try {
        await open();
      } catch (error) {
        await this.#ask(failure, reasonOf(error), OK);
      }
    });
  }

  /** Ignores a command while another one waits for an answer or for the disk. */
  async #oneAtATime<T>(command: () => Promise<T>): Promise<T | undefined> {
    if (this.#busy) return undefined;
    this.#busy = true;
    try {
      return await command();
    } finally {
      this.#busy = false;
      void this.#openArrived();
    }
  }

  async #openArrived() {
    if (this.#busy || this.#arrived.length === 0) return;
    await this.#oneAtATime(() => this.#open(this.#arrived.splice(0)));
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

  async #reopen({ paths, active }: Tabs) {
    const results = await Promise.allSettled(paths.map((path) => this.#read(path)));
    const reopened: OpenFile[] = [];
    let shown: OpenFile | undefined;
    const failures: string[] = [];
    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        reopened.push(result.value);
        if (index === active) shown = result.value;
      } else failures.push(`${fileName(paths[index])} (${reasonOf(result.reason)})`);
    });
    if (reopened.length > 0) {
      // The user may have started typing already.
      const typedIn = this.files.filter(({ isBlank }) => !isBlank);
      this.files = [...reopened, ...typedIn];
      if (!typedIn.includes(this.file)) this.file = shown ?? reopened[reopened.length - 1];
    }
    if (failures.length > 0) this.#tell(`Not reopened: ${failures.join(", ")}`);
  }

  /** Copies are only left if JazzPad did not close properly. */
  async #offerCopies() {
    const copies = await this.ipc.lastCopies().catch(() => null);
    if (!copies) return;
    const { usable, damaged } = copies;
    if (damaged.length > 0) {
      this.#tell(`Some unsaved text could not be recovered. What is left of it: ${damaged.join(", ")}`);
    }
    if (usable.length === 0) return;
    const answer = await this.#ask(
      "Recover your unsaved text?",
      "JazzPad did not close properly last time. Recovering does not change your files until you save them.",
      [{ label: "Discard" }, { label: "Recover", isDefault: true, isCancel: true }],
      usable.map(({ path }) => path ?? "A file that was never saved"),
    );
    const done: string[] = [];
    for (const copy of usable) {
      try {
        if (answer === "Recover") await this.#recover(copy);
        done.push(copy.id);
      } catch (error) {
        // The copy stays for the next start.
        this.#tell(`Could not recover ${copy.path ?? "a file that was never saved"}: ${reasonOf(error)}`);
      }
    }
    // The recovered tabs need copies of their own before the old ones go.
    await this.recovery.update();
    await this.ipc.discardCopies(done).catch(() => {});
  }

  /** Puts the text in the tab of its file, or in a new one. */
  async #recover({ id, path, format, seen }: RecoveryCopy) {
    const text = await this.ipc.loadCopy(id);
    let file: OpenFile;
    if (path === null) file = this.#untitled(this.files.filter(({ isBlank }) => !isBlank));
    else {
      try {
        file = await this.#read(path);
      } catch {
        // The file is gone, or cannot be opened any more. The text is still good.
        file = new OpenFile({ path, id: await this.ipc.identifyFile(path) }, { text: "", format });
        file.isMissing = true;
      }
    }
    file.recover(text, format, seen);
    const wasBlank = this.file.isBlank;
    if (!this.files.includes(file)) {
      this.files = [...this.files.filter(({ isBlank }) => !isBlank), file];
    }
    if (wasBlank) this.file = file;
  }

  /** The tab of the file if it is open already, or a new one that is not shown yet. */
  async #read(path: string): Promise<OpenFile> {
    const id = await this.ipc.identifyFile(path);
    return this.#fileWith(id) ?? new OpenFile({ path, id }, await this.ipc.openFile(path));
  }

  /** Shows that `path` is being opened if it takes long, as when a virus scanner checks it first. */
  async #telling<T>(path: string, opening: Promise<T>): Promise<T> {
    const timer = setTimeout(() => (this.opening = fileName(path)), SLOW);
    try {
      return await opening;
    } finally {
      clearTimeout(timer);
      this.opening = null;
    }
  }

  #fileWith(id: string): OpenFile | undefined {
    return this.files.find(({ place }) => place?.id === id);
  }

  /** Opens each path in a tab, and shows the last one. */
  async #open(paths: string[]) {
    const failures: { name: string; reason: string }[] = [];
    for (const path of paths) {
      try {
        const opened = await this.#telling(path, this.#read(path));
        // Looked at only now, because the user may have typed while the file was being read.
        const { file } = this;
        if (this.files.includes(opened)) this.file = opened;
        else if (file.isBlank) {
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

  /** Does what a change by another program asks for. */
  async #follow(file: OpenFile, check: FileCheck) {
    if (check.state === "missing" && !file.isMissing) {
      file.isMissing = true;
      this.#tell(`${file.name} was deleted or moved by another program. Its text is still here.`);
    }
    if (check.state !== "changed") return;
    if (file.hasEdits) {
      // Any other tab asks once it is on screen. Saving it asks in any case.
      if (!this.#isOnScreen(file)) return;
      const answer = await this.#ask(
        `Load the new version of ${file.name}?`,
        "Another program has changed this file, and you have unsaved changes. Loading the new version replaces your text.",
        [{ label: "Load new version" }, { label: "Keep mine", isCancel: true }],
      );
      if (answer === "Keep mine") {
        file.keep(check.version);
        return;
      }
    }
    try {
      if (file.place) file.reload(await this.ipc.openFile(file.place.path));
    } catch (error) {
      file.keep(check.version);
      this.#tell(
        `${file.name} was changed by another program and cannot be loaded again: ${reasonOf(error)} The tab keeps the text from before.`,
      );
    }
  }

  #isOnScreen(file: OpenFile): boolean {
    return this.diff ? this.diff.left === file || this.diff.right === file : this.file === file;
  }

  /** Adds to a notice that the user has not dismissed yet. */
  #tell(notice: string) {
    this.notice = this.notice === null ? notice : `${this.notice} ${notice}`;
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
    const unnamed = file.isUnnamed ? file.place : null;
    if (unnamed) place = null;
    let mayOverwrite = false;
    for (;;) {
      let title = `Could not save ${file.name}`;
      try {
        if (!place) {
          const path = await this.ipc.pickFileToSave(
            file.place?.path ?? file.name,
            fileTypesFor(file.place && !file.isUnnamed ? file.name : null, file.language),
          );
          if (path === null) return false;
          place = { path, id: await this.ipc.identifyFile(path) };
          const other = this.#fileWith(place.id);
          if (other && other !== file) {
            title = `${other.name} is open in another tab`;
            throw new Error("Close that tab first, or save under another name.");
          }
        }
        const { version, contents } = file;
        // Another file was picked in a dialog, which asks before replacing one.
        const seen = place === file.place && !mayOverwrite ? file.onDisk : null;
        const outcome = await this.ipc.saveFile(place.path, { ...contents, format }, seen);
        if (outcome.state === "saved") {
          file.markSaved(place, version, format, outcome.version);
          // The file now goes by its new name. The empty one is not worth a message if it stays.
          if (unnamed && unnamed.id !== place.id) await this.ipc.removeEmptyFile(unnamed.path).catch(() => {});
          return true;
        }
        if (outcome.state === "changed") {
          const answer = await this.#ask(
            `Replace the new version of ${file.name}?`,
            "Another program has changed this file since you opened or saved it. Saving now replaces those changes.",
            [{ label: "Replace" }, { label: "Cancel", isCancel: true }],
          );
          if (answer === "Cancel") return false;
          mayOverwrite = true;
          continue;
        }
        // Only Windows-1252 lacks characters.
        const answer = await this.#ask(
          `Convert ${file.name} to UTF-8?`,
          `Its encoding, Windows-1252, does not have the character “${outcome.character}”. UTF-8 has them all, but some older programs cannot read it.`,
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
