import type { FileContents, Ipc } from "../lib/ipc";

/** Stands in for the file engine, with a disk in memory. */
export function createFakeIpc(files: Record<string, string | FileContents> = {}) {
  const disk = new Map<string, FileContents>();
  const failures = new Map<string, Error>();
  const slow = new Map<string, Promise<void>>();
  let mayClose = async () => true;
  let toOpen: string | null = null;
  let toSave: string | null = null;
  const fake = {
    title: "",
    /** The paths suggested each time the user was asked where to save. */
    suggestedPaths: [] as string[],
    saves: 0,
    text: (path: string) => disk.get(path)?.text,
    bom: (path: string) => disk.get(path)?.bom,
    pickToOpen: (path: string | null) => void (toOpen = path),
    pickToSave: (path: string | null) => void (toSave = path),
    fail: (path: string, message: string) => void failures.set(path, new Error(message)),
    /** Opening this file takes until the returned function is called. */
    openSlowly: (path: string, text: string) => {
      disk.set(path, { text, bom: false });
      let finish = () => {};
      slow.set(path, new Promise((resolve) => (finish = resolve)));
      return () => finish();
    },
    /** What clicking the X of the window does. The answer tells whether it closed. */
    closeWindow: () => mayClose(),
    ipc: {
      pickFileToOpen: async () => toOpen,
      pickFileToSave: async (suggestedPath) => {
        fake.suggestedPaths.push(suggestedPath);
        return toSave;
      },
      openFile: async (path) => {
        await slow.get(path);
        const failure = failures.get(path);
        if (failure) throw failure;
        const contents = disk.get(path);
        if (!contents) throw new Error("The file no longer exists.");
        return { ...contents };
      },
      saveFile: async (path, contents) => {
        const failure = failures.get(path);
        if (failure) throw failure;
        fake.saves += 1;
        disk.set(path, { ...contents });
      },
      setTitle: (title) => void (fake.title = title),
      onCloseRequested: (handler) => void (mayClose = handler),
    } satisfies Ipc,
  };
  for (const [path, contents] of Object.entries(files)) {
    disk.set(path, typeof contents === "string" ? { text: contents, bom: false } : contents);
  }
  return fake;
}
