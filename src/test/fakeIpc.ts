import {
  type FileContents,
  type FileVersion,
  type Ipc,
  type Problem,
  type RecoveryCopy,
  NEW_FILE_FORMAT,
  type Tabs,
  type Theme,
  type WebPage,
} from "../lib/ipc";
import { useWindowsTheme } from "./theme";

/** Stands in for the file engine, with a disk in memory. */
export function createFakeIpc(files: Record<string, string | FileContents> = {}) {
  const disk = new Map<string, FileContents>();
  const failures = new Map<string, Error>();
  const slow = new Map<string, Promise<void>>();
  let arrive = (_paths: string[]) => {};
  let mayClose = async () => true;
  let toOpen: string[] = [];
  const copies = new Map<string, { copy: RecoveryCopy; text: string }>();
  const damaged: string[] = [];
  const links = new Map<string, string>();
  let toSave: string | null = null;
  const versionOf = ({ text, format }: FileContents): FileVersion => ({
    modified: "",
    length: text.length,
    hash: JSON.stringify([text, format]),
  });
  const fake = {
    title: "",
    /** The paths suggested each time the user was asked where to save. */
    suggestedPaths: [] as string[],
    /** The type that the save dialog started with last. */
    suggestedType: "",
    saves: 0,
    text: (path: string) => disk.get(path)?.text,
    format: (path: string) => disk.get(path)?.format,
    /** What was open last time, and will be next time. */
    tabs: { paths: [], active: null } as Tabs,
    /** Copies of unsaved text. They outlive a crash. */
    copies,
    /** Paths of recovery copies that cannot be read. */
    damaged,
    /** Files dropped on the window, or given to a second JazzPad. */
    arrive: (...paths: string[]) => arrive(paths),
    /** The theme to start with next time. */
    rememberedTheme: null as Theme | null,
    minimized: 0,
    defaultAppsOpened: 0,
    /** The types that Windows does not let JazzPad take. */
    protectedTypes: [] as string[],
    /** What Python and PowerShell answer. */
    toolProblems: null as Problem[] | null,
    webPages: [] as WebPage[],
    maximizeToggled: 0,
    pickToOpen: (...paths: string[]) => void (toOpen = paths),
    /** Makes `link` another path to the file at `path`. */
    link: (link: string, path: string) => void links.set(link, path),
    pickToSave: (path: string | null) => void (toSave = path),
    fail: (path: string, message: string) => void failures.set(path, new Error(message)),
    work: (path: string) => void failures.delete(path),
    /** What another program does. JazzPad notices when its window gets the focus. */
    change: (path: string, text: string, format = NEW_FILE_FORMAT) => void disk.set(path, { text, format }),
    remove: (path: string) => void disk.delete(path),
    /** Opening this file takes until the returned function is called. */
    openSlowly: (path: string, text: string) => {
      disk.set(path, { text, format: NEW_FILE_FORMAT });
      let finish = () => {};
      slow.set(path, new Promise((resolve) => (finish = resolve)));
      return () => finish();
    },
    /** What clicking the X of the window does. The answer tells whether it closed. */
    closeWindow: () => mayClose(),
    /** The same answer after JazzPad's own X was clicked. */
    closed: undefined as Promise<boolean> | undefined,
    ipc: {
      pickFilesToOpen: async () => toOpen,
      pickFileToSave: async (suggestedPath, types) => {
        fake.suggestedType = types[0].name;
        fake.suggestedPaths.push(suggestedPath);
        return toSave;
      },
      openFile: async (path) => {
        await slow.get(path);
        const failure = failures.get(path);
        if (failure) throw failure;
        const contents = disk.get(path);
        if (!contents) throw new Error("The file no longer exists.");
        return { ...contents, version: versionOf(contents) };
      },
      saveFile: async (path, contents, seen) => {
        const failure = failures.get(path);
        if (failure) throw failure;
        // Near enough to Windows-1252 for a test.
        const misfit = /[^\0-\xff]/u.exec(contents.text);
        if (contents.format.encoding === "windows-1252" && misfit) {
          return { state: "misfit", character: misfit[0] };
        }
        const now = disk.get(path);
        if (seen && now && versionOf(now).hash !== seen.hash) return { state: "changed" };
        fake.saves += 1;
        disk.set(path, { ...contents });
        return { state: "saved", version: versionOf(contents) };
      },
      removeEmptyFile: async (path) => {
        if (disk.get(path)?.text === "") disk.delete(path);
      },
      checkFiles: async (files) =>
        files.map(({ path, version }) => {
          const now = disk.get(path);
          if (!now) return { state: "missing" };
          const state = versionOf(now).hash === version.hash ? "same" : "changed";
          return { state, version: versionOf(now) };
        }),
      identifyFile: async (path) => links.get(path) ?? path.replaceAll("\\", "/").toLowerCase(),
      lastTabs: async (): Promise<Tabs> => fake.tabs,
      rememberTabs: async (tabs) => void (fake.tabs = tabs),
      storeCopy: async (copy, parts) => {
        const text = [...parts].map((part) => new TextDecoder().decode(part)).join("");
        copies.set(copy.id, { copy, text });
      },
      lastCopies: async () => ({
        usable: [...copies.values()].map(({ copy }) => copy),
        damaged,
      }),
      loadCopy: async (id) => {
        const found = copies.get(id);
        if (!found) throw new Error("The file no longer exists.");
        return found.text;
      },
      discardCopies: async (ids) => ids.forEach((id) => copies.delete(id)),
      onFilesArrive: (open) => void (arrive = open),
      setTitle: (title) => void (fake.title = title),
      setTheme: async (theme) => {
        useWindowsTheme(theme);
        fake.rememberedTheme = theme;
      },
      makeDefault: async (): Promise<{ total: number; left: string[] }> => ({ total: 39, left: fake.protectedTypes }),
      openDefaultApps: async () => void (fake.defaultAppsOpened += 1),
      openWebPage: async (page) => void fake.webPages.push(page),
      checkSyntax: async (): Promise<Problem[] | null> => fake.toolProblems,
      minimizeWindow: () => void (fake.minimized += 1),
      toggleMaximizeWindow: () => void (fake.maximizeToggled += 1),
      closeWindow: () => void (fake.closed = mayClose()),
      onCloseRequested: (handler) => void (mayClose = handler),
    } satisfies Ipc,
  };
  for (const [path, contents] of Object.entries(files)) {
    disk.set(path, typeof contents === "string" ? { text: contents, format: NEW_FILE_FORMAT } : contents);
  }
  return fake;
}
