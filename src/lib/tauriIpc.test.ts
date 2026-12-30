import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, expect, it } from "vitest";
import { NEW_FILE_FORMAT } from "./ipc";
import { createTauriIpc } from "./tauriIpc";

// `src-tauri/tests/transfer_seam.rs` tests the other side against the same bytes.
const VERSION = { modified: "12", length: 3, hash: "a" };
const FRAME_HEADER =
  '\x54\0\0\0{"encoding":"utf-16le","bom":true,' +
  '"version":{"modified":"12","length":3,"hash":"a"}}';
const SAVE_HEADER =
  "%7B%22path%22%3A%22C%3A%2F%C3%A9.txt%22%2C%22encoding%22%3A%22windows-1252%22" +
  "%2C%22bom%22%3Afalse%2C%22seen%22%3Anull%7D";
const bytes = (text: string) => Uint8Array.from(text, (character) => character.charCodeAt(0));

afterEach(clearMocks);

function tauriAnswering(answer: (command: string, args: unknown, headers: unknown) => unknown) {
  mockWindows("main");
  mockIPC(() => {});
  const internals = (window as unknown as Record<string, { invoke: unknown }>).__TAURI_INTERNALS__;
  internals.invoke = async (command: string, args: unknown, options?: { headers: unknown }) =>
    answer(command, args, options?.headers);
  return createTauriIpc();
}

it("reads a file from raw bytes", async () => {
  const ipc = tauriAnswering(() => bytes(`${FRAME_HEADER}\u00c3\u00a9\r\n`).buffer);
  expect(await ipc.openFile("C:/\u00e9.txt")).toEqual({
    text: "\u00e9\r\n",
    format: { encoding: "utf-16le", bom: true },
    version: VERSION,
  });
});

it("keeps a second byte order mark, which is part of the text", async () => {
  const ipc = tauriAnswering(() => bytes(`${FRAME_HEADER}\u00ef\u00bb\u00bfa`).buffer);
  expect((await ipc.openFile("a")).text).toBe("\ufeffa");
});

it("sends a file as raw bytes, with the rest in a header", async () => {
  const sent: unknown[] = [];
  const ipc = tauriAnswering((...call) => {
    sent.push(...call);
    return { state: "saved", version: VERSION };
  });
  const contents = { text: "\u00e9\r\n", format: { encoding: "windows-1252", bom: false } } as const;
  const outcome = await ipc.saveFile("C:/\u00e9.txt", contents, null);
  expect(outcome).toEqual({ state: "saved", version: VERSION });
  const [command, body, headers] = sent;
  expect(command).toBe("save_file");
  expect([...(body as Uint8Array)]).toEqual([0xc3, 0xa9, 0x0d, 0x0a]);
  expect(headers).toEqual({ "x-jazzpad-file": SAVE_HEADER });
});

it("passes on the reason when the file engine refuses", async () => {
  const ipc = tauriAnswering(() => Promise.reject("The file is read-only."));
  const saved = ipc.saveFile("a", { text: "", format: NEW_FILE_FORMAT }, null);
  await expect(saved).rejects.toThrow("The file is read-only.");
});

it("sends a recovery copy in parts, and then the rest about it", async () => {
  const sent: unknown[][] = [];
  const ipc = tauriAnswering((...call) => void sent.push(call));
  const copy = { id: "a", path: null, format: NEW_FILE_FORMAT, seen: null };
  await ipc.storeCopy(copy, [bytes("one"), bytes("four")]);
  expect(sent).toEqual([
    ["append_copy", bytes("one"), { "x-jazzpad-copy": '{"id":"a","offset":0}' }],
    ["append_copy", bytes("four"), { "x-jazzpad-copy": '{"id":"a","offset":3}' }],
    [
      "finish_copy",
      { header: { id: "a", path: null, seen: null, encoding: "utf-8", bom: false, length: 7 } },
      undefined,
    ],
  ]);
});
