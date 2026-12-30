# JazzPad: version 1

Status: draft, waiting for review.

## What it is

An old-school text editor that opens any text or script file, highlights it properly and saves it without changing anything you did not type. It looks like JazzDocs, but the main window is only the editor.

## What it does

- **Files:** new, open, save and save as. Open by drag and drop, from the command line, or with "Open with" in Explorer.
- **Tabs:** one window. A file opened from Explorer becomes a tab in it. Unsaved tabs are marked.
- **Highlighting:** the language comes from the file name or extension, and can be changed by hand. Unknown files are plain text.
- **Editing:** line numbers, undo and redo, auto-indent, Tab to indent, matching brackets, go to line, word wrap on or off.
- **Find and replace:** match case, whole word and regular expressions.
- **Look:** JazzDocs' title bar and tabs, light and dark themes, zoom, and one bundled coding font (JetBrains Mono).
- **Status bar:** line and column, language, encoding and line endings.
- **Safety:** asks before closing unsaved work, recovers it after a crash, and warns when another program has changed the file.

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
- **Text files:** Jazz with a purple TXT badge.

The sources are in `icons/`. `python icons/build.py` renders them into `src-tauri/`.

## What it leaves out

Bold, italics and any other formatting, Markdown preview, AI, plugins, a file tree, a terminal, running scripts, autocomplete, error checking, Git, accounts and telemetry.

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
2. **Tabs:** JazzDocs' title bar and tabs, themes, one window, drag and drop.
3. **Editing:** find and replace, go to line, status bar, wrap and zoom.
4. **Safety:** recovery, and changes made by other programs.
5. **Release:** icon, "Open with" and an installer.

## To decide

- **Default app:** decided: JazzPad is meant to be the default for `.txt` and code files. Still open: the exact list of extensions, and how the installer gets Windows to accept it.
- **Reopen the last tabs at start:** proposed: no, start with an empty file.
- **Linux:** proposed: Windows only for version 1.
