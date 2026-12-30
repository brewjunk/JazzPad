# JazzPad: version 1

Status: agreed.

## What it is

An old-school text editor that opens any text or script file, highlights it properly and saves it without changing anything you did not type. It looks like JazzDocs, but the main window is only the editor.

## What it does

- **Files:** new, open, save and save as. Open by drag and drop, from the command line, or with "Open with" in Explorer.
- **Tabs:** one window. A file opened from Explorer becomes a tab in it. Unsaved tabs are marked. The last tabs reopen at start.
- **Highlighting:** the language comes from the file name or extension, and can be changed by hand. Unknown files are plain text. It stays on for large files.
- **Editing:** line numbers, undo and redo, auto-indent, Tab to indent (the file's own style, or 4 spaces), matching brackets, go to line, word wrap (starts on for `.txt` and `.log`, off for code).
- **Find and replace:** match case, whole word and regular expressions.
- **Diff mode:** compares two open tabs side by side, view-only. The first tab picked goes on the left, the second on the right. Removed is red, added is green. Ctrl+Down and Ctrl+Up go to the next and previous change.
- **Look:** JazzDocs' title bar and tabs, light and dark themes (following Windows until one is picked), zoom, and one bundled coding font (JetBrains Mono). One small menu, no toolbar.
- **Status bar:** line and column, language, encoding and line endings.
- **Safety:** one warning lists all unsaved files before closing. Unsaved work is recovered after a crash. A file changed by another program reloads by itself, unless it has unsaved edits: then JazzPad asks.

## Never damage a file

- Keep the encoding, including whether there is a byte order mark (BOM). Support UTF-8, UTF-16 and Windows-1252.
- Keep the line endings (CRLF or LF), even in a file that mixes them.
- Do not trim spaces or add a final newline.
- Saving a file with no edits gives exactly the same bytes.
- If a typed character does not fit the file's encoding, ask before converting to UTF-8.
- Do not open binary files as text. Say why instead.
- Replace the file only once the new version is fully written.

New files are UTF-8 without a BOM, with CRLF line endings.

## Icons

- **App:** Jazz in a yellow construction hat with a black outline.
- **Code files:** Jazz with a green CODE badge.
- **`.txt` files:** Jazz with a purple TXT badge.
- **`.log` files:** Jazz with an orange LOG badge.

The sources are in `icons/`. `python icons/build.py` renders them into `src-tauri/`.

## File types

A "Make default" button opens Windows settings, where the user confirms the types. Windows does not let an app replace a chosen default by itself.

| Files | JazzPad |
|---|---|
| `.txt` `.log` | Default |
| `.csv` `.json` `.jsonc` `.xml` `.yaml` `.yml` `.toml` `.ini` `.cfg` `.conf` `.env` | Default, CODE icon |
| `.py` `.c` `.h` `.cpp` `.hpp` `.cs` `.rs` `.go` `.java` `.kt` `.rb` `.php` `.lua` `.sql` `.sh` `.css` `.scss` `.js` `.mjs` `.ts` `.tsx` `.jsx` `.svelte` `.vue` `.ps1` `.psm1` | Default, CODE icon |
| `.bat` `.cmd` `.vbs` `.reg` | "Open with" only: they run when double-clicked |
| `.md` | "Open with" only: JazzDocs opens these |
| `.html` `.svg` | Left with the browser |

## What it leaves out

Bold, italics and any other formatting, Markdown preview, tables for CSV, auto-save, editing or merging in Diff mode, AI, plugins, a file tree, a terminal, running scripts, autocomplete, error checking, Git, accounts and telemetry.

## How it is built

Tauri 2, Rust, Svelte 5, TypeScript, Tailwind 4 and CodeMirror 6: the same as JazzDocs, without TipTap and PDFium.

| From JazzDocs | How |
|---|---|
| Theme, fonts and window style | Copy |
| `fs_util.rs` (safe saving) | Copy. Reading must change, because JazzDocs only reads UTF-8 |
| `RawMarkdownPane.svelte` | Starting point for the editor, with all languages instead of Markdown |
| `Titlebar.svelte`, `App.svelte` | Take the frame and tabs, leave the PDF and Markdown parts |
| Opening, saving, closing and recovery | Adapt |
| Find bar | Keep the look, use CodeMirror's search |

## Order of work

1. **One file:** a window that opens, highlights, edits and saves one file, with tests that its bytes are kept.
2. **Tabs:** JazzDocs' title bar and tabs, themes, one window, drag and drop, last tabs reopened.
3. **Editing:** find and replace, go to line, status bar, wrap and zoom.
4. **Diff mode.**
5. **Safety:** recovery, and changes made by other programs.
6. **Release:** file types, "Make default" and an installer.

## Scope of version 1

Windows only, for personal use: a normal installer, no Microsoft Store package. Linux may follow later.
