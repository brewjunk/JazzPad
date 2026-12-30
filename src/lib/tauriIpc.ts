import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { FileError, type FileErrorKind, type Ipc } from "./ipc";

/** The other side of `src-tauri/src/lib.rs`, which describes how the text travels as raw bytes. */
const FILE_HEADER = "x-jazzpad-file";

export function createTauriIpc(): Ipc {
  const appWindow = getCurrentWindow();
  return {
    pickFileToOpen: () => open({ multiple: false, directory: false }),
    pickFileToSave: (suggestedPath) => save({ defaultPath: suggestedPath }),
    async openFile(path) {
      const frame = await invoke<ArrayBuffer>("open_file", { path }).catch(asFileError);
      const textStart = 4 + new DataView(frame).getUint32(0, true);
      const header = new TextDecoder().decode(new Uint8Array(frame, 4, textStart - 4));
      // The engine took the byte order mark off. Another one is part of the text.
      const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
      const { bom } = JSON.parse(header) as { bom: boolean };
      return { text: decoder.decode(new Uint8Array(frame, textStart)), bom };
    },
    async saveFile(path, { text, bom }) {
      const header = encodeURIComponent(JSON.stringify({ path, bom }));
      await invoke("save_file", new TextEncoder().encode(text), {
        headers: { [FILE_HEADER]: header },
      }).catch(asFileError);
    },
    setTitle: (title) => void appWindow.setTitle(title),
    onCloseRequested: (mayClose) =>
      void appWindow.onCloseRequested(async (event) => {
        if (!(await mayClose())) event.preventDefault();
      }),
  };
}

function asFileError(error: unknown): never {
  if (typeof error === "object" && error !== null && "kind" in error && "message" in error) {
    throw new FileError(error.kind as FileErrorKind, String(error.message));
  }
  throw new FileError("other", String(error));
}
