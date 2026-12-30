import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import type { FileCheck, FileFormat, FileVersion, Ipc, SaveOutcome, Tabs } from "./ipc";

/** The other side of `src-tauri/src/transfer.rs`, which describes how files travel as raw bytes. */
const FILE_HEADER = "x-jazzpad-file";

export function createTauriIpc(): Ipc {
  const appWindow = getCurrentWindow();
  return {
    pickFilesToOpen: async () => (await open({ multiple: true, directory: false })) ?? [],
    pickFileToSave: (suggestedPath) => save({ defaultPath: suggestedPath }),
    async openFile(path) {
      const frame = await invoke<ArrayBuffer>("open_file", { path }).catch(asError);
      const textStart = 4 + new DataView(frame).getUint32(0, true);
      const header = new TextDecoder().decode(new Uint8Array(frame, 4, textStart - 4));
      // The engine took the byte order mark off. Another one is part of the text.
      const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
      const { version, ...format } = JSON.parse(header) as FileFormat & { version: FileVersion };
      return { text: decoder.decode(new Uint8Array(frame, textStart)), format, version };
    },
    async saveFile(path, { text, format }, seen) {
      const header = encodeURIComponent(JSON.stringify({ path, ...format, seen }));
      return invoke<SaveOutcome>("save_file", new TextEncoder().encode(text), {
        headers: { [FILE_HEADER]: header },
      }).catch(asError);
    },
    checkFiles: (files) => invoke<FileCheck[]>("check_files", { files }).catch(asError),
    identifyFile: (path) => invoke<string>("identify_file", { path }).catch(asError),
    lastTabs: () => invoke<Tabs>("last_tabs").catch(asError),
    rememberTabs: (tabs) => invoke<void>("remember_tabs", { tabs }).catch(asError),
    onFilesArrive(open) {
      const takeWaiting = async () => open(await invoke<string[]>("take_waiting_files"));
      // Asks only once it is listening, so that no file can arrive in between.
      void listen("files-waiting", takeWaiting).then(takeWaiting);
      void getCurrentWebview().onDragDropEvent(({ payload }) => {
        if (payload.type === "drop") open(payload.paths);
      });
    },
    setTitle: (title) => void appWindow.setTitle(title),
    setTheme: (theme) => invoke<void>("set_theme", { theme }).catch(asError),
    minimizeWindow: () => void appWindow.minimize(),
    toggleMaximizeWindow: () => void appWindow.toggleMaximize(),
    closeWindow: () => void appWindow.close(),
    onCloseRequested: (mayClose) =>
      void appWindow.onCloseRequested(async (event) => {
        if (!(await mayClose())) event.preventDefault();
      }),
  };
}

/** The file engine fails with only a message. */
function asError(reason: unknown): never {
  throw new Error(String(reason));
}
