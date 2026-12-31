import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  FileCheck,
  FileFormat,
  FileVersion,
  Ipc,
  Problem,
  RecoveryCopy,
  SaveOutcome,
  Tabs,
} from "./ipc";

/** The other side of `src-tauri/src/transfer.rs`, which describes how files travel as raw bytes. */
const FILE_HEADER = "x-jazzpad-file";
/** For a part of a recovery copy, as `src-tauri/src/recovery.rs` describes it. */
const PART_HEADER = "x-jazzpad-copy";

export function createTauriIpc(): Ipc {
  const appWindow = getCurrentWindow();
  return {
    pickFilesToOpen: async () => (await open({ multiple: true, directory: false })) ?? [],
    pickFileToSave: (suggestedPath, types) => save({ defaultPath: suggestedPath, filters: types }),
    async openFile(path) {
      const frame = await invoke<ArrayBuffer>("open_file", { path }).catch(asError);
      const textStart = 4 + new DataView(frame).getUint32(0, true);
      const header = new TextDecoder().decode(new Uint8Array(frame, 4, textStart - 4));
      const { version, ...format } = JSON.parse(header) as FileFormat & { version: FileVersion };
      return { text: decodeText(frame, textStart), format, version };
    },
    async saveFile(path, { text, format }, seen) {
      const header = encodeURIComponent(JSON.stringify({ path, ...format, seen }));
      return invoke<SaveOutcome>("save_file", new TextEncoder().encode(text), {
        headers: { [FILE_HEADER]: header },
      }).catch(asError);
    },
    removeEmptyFile: (path) => invoke<void>("remove_empty_file", { path }).catch(asError),
    checkFiles: (files) => invoke<FileCheck[]>("check_files", { files }).catch(asError),
    identifyFile: (path) => invoke<string>("identify_file", { path }).catch(asError),
    lastTabs: () => invoke<Tabs>("last_tabs").catch(asError),
    rememberTabs: (tabs) => invoke<void>("remember_tabs", { tabs }).catch(asError),
    async storeCopy({ format, ...copy }, parts) {
      let offset = 0;
      for (const part of parts) {
        const header = JSON.stringify({ id: copy.id, offset });
        await invoke<void>("append_copy", part, { headers: { [PART_HEADER]: header } }).catch(asError);
        offset += part.length;
      }
      const header = { ...copy, ...format, length: offset };
      await invoke<void>("finish_copy", { header }).catch(asError);
    },
    async lastCopies() {
      type FlatCopy = Omit<RecoveryCopy, "format"> & FileFormat;
      const { usable, damaged } = await invoke<{ usable: FlatCopy[]; damaged: string[] }>(
        "last_copies",
      ).catch(asError);
      return {
        usable: usable.map(({ id, path, seen, encoding, bom }) => ({
          id,
          path,
          seen,
          format: { encoding, bom },
        })),
        damaged,
      };
    },
    async loadCopy(id) {
      return decodeText(await invoke<ArrayBuffer>("load_copy", { id }).catch(asError));
    },
    discardCopies: (ids) => invoke<void>("discard_copies", { ids }).catch(asError),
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
    makeDefault: () => invoke<{ total: number; left: string[] }>("make_default").catch(asError),
    openDefaultApps: () => invoke<void>("open_default_apps").catch(asError),
    openWebPage: (page) => invoke<void>("open_web_page", { page }).catch(asError),
    checkSyntax: (tool, text) => invoke<Problem[] | null>("check_syntax", { tool, text }).catch(asError),
    minimizeWindow: () => void appWindow.minimize(),
    toggleMaximizeWindow: () => void appWindow.toggleMaximize(),
    closeWindow: () => void appWindow.close(),
    onCloseRequested: (mayClose) =>
      void appWindow.onCloseRequested(async (event) => {
        if (!(await mayClose())) event.preventDefault();
      }),
  };
}

function decodeText(bytes: ArrayBuffer, start = 0): string {
  // The engine took the byte order mark off. Another one is part of the text.
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  return decoder.decode(new Uint8Array(bytes, start));
}

/** The file engine fails with only a message. */
function asError(reason: unknown): never {
  throw new Error(String(reason));
}
