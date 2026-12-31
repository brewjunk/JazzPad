# JazzPad: version 1

Status: agreed and reviewed.

## What it is

An old-school text editor that opens any text or script file, highlights it properly and saves it without changing anything you did not type. It looks like JazzDocs, but the main window is only the editor.

## What it does

- **Files:** new, open, save and save as. Open by drag and drop, from the command line, or with "Open with" in Explorer.
- **Tabs:** one window. A file opened from Explorer becomes a tab in it. Unsaved tabs are marked. The last tabs reopen at start.
- **Highlighting:** the language comes from the file name or extension, and can be changed by hand. Unknown files are plain text. It stays on for large files.
- **Editing:** line numbers, undo and redo, auto-indent, Tab to indent (the file's own style, or 4 spaces), matching brackets (at the cursor, or else the nearest pair around it), go to line, word wrap (starts on for `.txt` and `.log`, off for code).
- **Find and replace:** match case, whole word and regular expressions.
- **Diff mode:** compares two open tabs side by side, view-only. A switch at the right of the title bar turns it on and shows the open tabs to pick from. The first tab picked goes on the left, the second on the right. Removed is red, added is green. Ctrl+Down and Ctrl+Up go to the next and previous change.
- **Look:** JazzDocs' title bar and tabs, light and dark themes (following Windows until one is picked), zoom, and one bundled coding font (JetBrains Mono). No toolbar.
- **Menus:** File, Edit, View and Help, as in JazzDocs. They reach every command and show its shortcut. "Close JazzPad" is at the bottom of File and asks first; with unsaved files, only the warning about those appears. "Close all tabs" warns once about unsaved files too.
- **Check:** a button at the right of the title bar looks for mistakes in the syntax when asked, and never changes or runs the text. It turns into a green tick or the number of problems. They are underlined and listed below the text, and F8 goes to the next one. "Tidy up JSON" indents a JSON file anew.
- **Help:** a quick guide with every shortcut and a few tips, and "About JazzPad" with the version and links to GitHub.
- **Status bar:** line and column, language, encoding and line endings. Clicking the line endings switches the file between CRLF and LF.
- **Safety:** one warning lists all unsaved files before closing. Unsaved work is recovered after a crash. A file changed by another program reloads by itself, unless it has unsaved edits: then JazzPad asks.

## Never damage a file

- Keep the encoding, including whether there is a byte order mark (BOM). Support UTF-8, UTF-16 and Windows-1252.
- Keep the line endings (CRLF, LF or lone CR), even in a file that mixes them. Only the status bar switch changes them.
- Do not trim spaces or add a final newline.
- Saving a file with no edits gives exactly the same bytes.
- If a typed character does not fit the file's encoding, ask before converting to UTF-8.
- Do not open binary files as text. Say why instead.
- Open a file only if it can be written back to exactly the same bytes.
- Replace the file only once the new version is fully written.

New files are UTF-8 without a BOM, with CRLF line endings.

## Icons

- **App:** Jazz in a yellow construction hat with a black outline.
- **Code files:** the same with a green CODE badge.
- **`.txt` files:** the same with a purple TXT badge.
- **`.log` files:** the same with an orange LOG badge.

The hat tells JazzPad's icons from those of JazzDocs.

The sources are in `icons/`. `python icons/build.py` renders them into `src-tauri/`.

## File types

"Make default" in the Help menu makes JazzPad the default with one click for every type that has no chosen program yet. Windows does not let an app replace a chosen one, so JazzPad lists those types and offers to open its page in Windows settings, where the user changes them. Uninstalling puts the earlier defaults back.

The New menu of Explorer has "JazzPad File", with JazzPad's icon. It creates an empty file called `Untitled` in that folder and opens it. The first save asks for a name and a file type, and the file goes by that name from then on.

The save dialog lists the file types. The one picked there adds its extension to the name. The list starts with the type of the file, or for a new file with that of the language picked for it.

| Files | JazzPad |
|---|---|
| `.txt` `.log` | Default |
| `.csv` `.json` `.jsonc` `.xml` `.yaml` `.yml` `.toml` `.ini` `.cfg` `.conf` `.env` | Default, CODE icon |
| `.py` `.c` `.h` `.cpp` `.hpp` `.cs` `.rs` `.go` `.java` `.kt` `.rb` `.php` `.lua` `.sql` `.sh` `.css` `.scss` `.js` `.mjs` `.ts` `.tsx` `.jsx` `.svelte` `.vue` `.ps1` `.psm1` | Default, CODE icon |
| `.bat` `.cmd` `.vbs` `.reg` | "Open with" only: they run when double-clicked |
| `.md` | "Open with" only: JazzDocs opens these |
| `.html` `.svg` | Left with the browser |

## Highlighting

CodeMirror's language list covers most file types. These need their own rule:

| Files | Highlighted as |
|---|---|
| `.jsonc` | JSON, with comments allowed |
| `.conf` `.cfg` `.env` `.reg` `.editorconfig` | Settings file, like `.ini` (`nginx.conf` keeps its own language) |
| `.svelte` | HTML with its scripts and styles |
| `.bashrc` `.profile` | Shell |
| `.bat` `.cmd` | Batch: a small highlighter of our own |
| `Makefile` | Makefile: a small highlighter of our own |
| `.txt` `.log` `.csv` `.gitignore` | Plain text |

## Checking syntax

| Files | Checked with |
|---|---|
| JSON, YAML, TOML, XML, JavaScript, TypeScript | An exact parser that comes with JazzPad |
| Python, PowerShell | Python or Windows PowerShell on this PC, which only read the text, and do not look for the modules it names |
| HTML, CSS, SCSS, Rust, PHP | The parser that colours the text. The panel says that this is a rough check |

Other languages cannot be checked. C, C++, Go and Java are left out because their colouring parsers call a fifth or more of correct files wrong.

## What it leaves out

Bold, italics and any other formatting, Markdown preview, tables for CSV, auto-save, editing or merging in Diff mode, AI, plugins, a file tree, a terminal, running scripts, autocomplete, checking while typing, checking types or what the code does, Git, accounts and telemetry.

## How it is built

Tauri 2, Rust, Svelte 5, TypeScript, Tailwind 4 and CodeMirror 6: the same as JazzDocs, without TipTap and PDFium.

| From JazzDocs | How |
|---|---|
| Theme, fonts and window style | Copy |
| `fs_util.rs` (safe saving) | Copy. Reading must change, because JazzDocs only reads UTF-8 |
| `RawMarkdownPane.svelte` | Starting point for the editor, with all languages instead of Markdown |
| `Titlebar.svelte`, `App.svelte` | Take the frame and tabs, leave the PDF and Markdown parts |
| Opening, saving, closing and recovery | Adapt, but not how line endings are restored: that can guess wrong between identical lines |
| Find bar | Keep the look, use CodeMirror's search |

## Scope of version 1

Windows only: two installers on GitHub, no Microsoft Store package. Linux may follow later.

- **`.exe`:** for the current user, without administrator rights. This is the one for most people.
- **`.msi`:** for everyone on the PC, with administrator rights. It registers the same file types and the New menu.

GitHub builds both and tries them on a clean Windows. The files of a release are the ones that passed. `PRIVACY.md` and `SECURITY.md` say what JazzPad stores and how it protects files: keep them true when something changes.

## Tickets

The work is split into 14 tickets. A ticket can start once the ones it waits for are done. GitHub holds the working copy, under [issue #1](https://github.com/brewjunk/JazzPad/issues/1), which also has the user stories and the technical and testing decisions. If a review changes a ticket, change it in both places.

| Ticket | Waits for |
|---|---|
| [#2](https://github.com/brewjunk/JazzPad/issues/2) Open, edit and save one file safely | Nothing |
| [#3](https://github.com/brewjunk/JazzPad/issues/3) Other encodings and binary files | #2 |
| [#4](https://github.com/brewjunk/JazzPad/issues/4) Tabs, the JazzDocs look and closing safely | #2 |
| [#5](https://github.com/brewjunk/JazzPad/issues/5) Open from Windows and reopen last tabs | #4 |
| [#6](https://github.com/brewjunk/JazzPad/issues/6) Status bar and editing comforts | #3, #4 |
| [#7](https://github.com/brewjunk/JazzPad/issues/7) Find and replace | #4 |
| [#8](https://github.com/brewjunk/JazzPad/issues/8) Diff mode | #3, #4 |
| [#9](https://github.com/brewjunk/JazzPad/issues/9) Crash recovery | #5 |
| [#10](https://github.com/brewjunk/JazzPad/issues/10) Files changed by another program | #3, #4 |
| [#11](https://github.com/brewjunk/JazzPad/issues/11) Large files | #3, #4 |
| [#12](https://github.com/brewjunk/JazzPad/issues/12) Installer, file types and "Make default" | #5 |
| [#13](https://github.com/brewjunk/JazzPad/issues/13) Menus, Diff switch and Help | #8, #12 |
| [#14](https://github.com/brewjunk/JazzPad/issues/14) One-click default, JazzPad File in the New menu, and file types when saving | #12, #13 |
| [#15](https://github.com/brewjunk/JazzPad/issues/15) Check the syntax, tidy up JSON, and hard hats on every icon | #12, #13 |

### #2: Open, edit and save one file safely

JazzPad starts as a window where I can create, open, edit and save one text or code file. The language is recognised from the file name and highlighted. Saving changes only what I edited. This ticket also sets up the app, both test seams from the spec, and one command that runs every check.

- [ ] The app starts on Windows with an empty document, using the finished app icon
- [ ] New, Open, Save and Save as work, each with a shortcut
- [ ] The language comes from the file name or extension, following the highlighting table in the spec; unknown files are plain text
- [ ] Line numbers, undo, redo, auto-indent and matching brackets work, in JetBrains Mono
- [ ] Saving an unedited UTF-8 file gives exactly the same bytes
- [ ] After an edit, untouched lines keep their own line endings, including in a file that mixes CRLF, LF and lone CR. The endings are tracked with the text through every edit, undo and redo, not worked out by comparing text when saving
- [ ] Trailing spaces and a missing final newline are kept
- [ ] New files are UTF-8 without a BOM, with CRLF line endings
- [ ] A failed save leaves the original file whole and shows a clear message
- [ ] Until other encodings are supported, a file that is not valid UTF-8 is refused with a reason, never opened damaged
- [ ] New, Open and closing the window ask before losing unsaved edits
- [ ] File engine tests compare real bytes on disk; whole window tests click and type as a user would
- [ ] One command runs the type check, interface tests, Rust lint and Rust tests
- [ ] New lines, typed or pasted, get the file's most common line ending
- [ ] Saving waits out a short lock by another program, such as a virus scanner
- [ ] Saving through a symbolic link changes the file it points to and keeps the link
- [ ] A read-only file opens normally; saving it explains why it failed and offers Save as
- [ ] File contents travel between the window and the file engine as raw bytes, not JSON

### #3: Other encodings and binary files

I can open and save files in the encodings Windows programs use without damaging them, and JazzPad explains why it won't open a binary file.

- [ ] UTF-8 with and without a BOM, UTF-16 (both byte orders) and Windows-1252 files open with the right text
- [ ] Saving any of them unedited gives exactly the same bytes, including the BOM
- [ ] Saving after an edit keeps the encoding and the BOM
- [ ] If a typed character does not fit the encoding, JazzPad asks before converting to UTF-8; cancelling leaves the file and the edits as they were
- [ ] Binary files are not opened, and the message says why
- [ ] File engine tests cover each encoding with mixed line endings and no final newline
- [ ] UTF-16 without a BOM opens when its pattern of zero bytes is clear; otherwise the file is refused as binary
- [ ] Terminal colour codes (escape characters) do not make a log count as binary
- [ ] Bytes that Windows-1252 leaves undefined are kept
- [ ] If a file could not be written back to exactly the same bytes, it is refused with a reason

### #4: Tabs, the JazzDocs look and closing safely

Every file is a tab in one window that looks like JazzDocs: title bar, tabs, editor and one small menu, with no toolbar. I am warned once before unsaved work is lost.

- [ ] Several files can be open, each keeping its own text, undo history, cursor and scroll position
- [ ] Opening an already open file shows its tab instead of a second copy, even when the path differs in case, slashes, short (8.3) names, a `\\?\` prefix or a symbolic link
- [ ] Unsaved tabs are marked
- [ ] Closing a modified tab asks to save, not save or cancel
- [ ] Closing the window shows one warning listing all unsaved files, with Save all, Don't save and Cancel
- [ ] If a save fails or is cancelled during Save all, the window stays open
- [ ] The menu reaches every command and shows its shortcut
- [ ] The theme follows Windows until I pick light or dark, and the choice is remembered
- [ ] Ctrl+Tab and Ctrl+Shift+Tab go to the next and previous tab; Ctrl+W and a middle click close one

### #5: Open from Windows and reopen last tabs

However I open a file, it arrives as a tab in the one JazzPad window. When I start JazzPad, my last tabs are back.

- [ ] Dropping one or several files on the window opens them as tabs
- [ ] Files given on the command line, as "Open with" does, open as tabs
- [ ] A second launch passes its files to the running window and brings it to the front
- [ ] The last tabs reopen at start, in the same order
- [ ] Starting JazzPad with a file reopens the last tabs too, with that file in front
- [ ] Files that no longer exist are skipped with a short notice
- [ ] With no earlier tabs, JazzPad starts with an empty document
- [ ] A file that is already open is recognised however it arrives: Explorer, command line or drag and drop

### #6: Status bar and editing comforts

A status bar tells me what I am editing, and the editor adapts to the file.

- [ ] The status bar shows line and column, language, encoding and line endings, and says when line endings are mixed
- [ ] The language can be changed by hand for a tab
- [ ] Go to line works
- [ ] Word wrap starts on for .txt and .log and off for code, with a switch
- [ ] Zoom in, zoom out and reset work
- [ ] Tab uses the file's own indent style, or 4 spaces when there is none to copy
- [ ] Every new command is in the menu and has a shortcut
- [ ] Clicking the line endings in the status bar switches the whole file to CRLF or LF; the tab is marked unsaved, undo restores the earlier endings, and the disk is untouched until saving
- [ ] The encoding is shown only and cannot be switched

### #7: Find and replace

I can find and replace text in the current tab, from a bar that looks like the one in JazzDocs.

- [ ] Find highlights the matches, and goes to the next and previous one
- [ ] Match case, whole word and regular expressions can be switched on and off
- [ ] An invalid regular expression shows a message instead of failing
- [ ] Replace one and Replace all work, and Replace all is a single undo step
- [ ] Replacing keeps the line endings of untouched lines, and a line break added by a replacement (`\n`) gets the file's most common ending
- [ ] Find and Replace are in the menu, have shortcuts, and close with Esc

### #8: Diff mode

I press Diff, pick two open tabs, and see them side by side with every difference marked. It is view-only, and turning it off puts me back where I was.

- [ ] The Diff button lists the open tabs; it is disabled with fewer than two
- [ ] The first tab picked goes on the left, the second on the right; none is picked for me, and no more than two can be picked
- [ ] Diff mode replaces the editor area, is labelled "Diff mode", and neither side can be edited
- [ ] Removed lines are red on the left and added lines green on the right; changed words inside a line have a stronger shade
- [ ] Every text difference counts, including spaces, and unsaved edits are compared
- [ ] A note says when line endings or encoding differ, even if the text is the same
- [ ] Both sides scroll together, with matching lines level
- [ ] Ctrl+Down and Ctrl+Up go to the next and previous change
- [ ] Pressing Diff again or Esc returns to the same tab, cursor and scroll position
- [ ] The colours are readable in both themes
- [ ] Choosing a tab, opening a file or closing a compared tab leaves Diff mode
- [ ] If a compared file reloads because it changed on disk, the diff updates
- [ ] Comparing two large, very different files does not freeze the window; the comparison may be coarser, but never hides a difference

### #9: Crash recovery

If JazzPad or the PC stops unexpectedly, my unsaved text is offered back at the next start. My real files change only when I save.

- [ ] Unsaved text, including in files never saved, is copied regularly to the app's own data folder
- [ ] After a crash, the next start offers the unsaved text back
- [ ] Recovered tabs are marked unsaved and do not duplicate the reopened tabs
- [ ] Recovering never writes to the real file
- [ ] The copy is removed once the work is saved or deliberately discarded
- [ ] A damaged recovery copy does not stop JazzPad starting
- [ ] Tests cover a crash with several unsaved tabs
- [ ] Recovery copies are written in the background after a short pause in typing, and cause no typing delay in a large file

### #10: Files changed by another program

When another program changes an open file, I see the new version, or I am asked if I have unsaved edits.

- [ ] A tab without unsaved edits reloads by itself and keeps its place where possible
- [ ] A tab with unsaved edits asks whether to keep mine or load the new version
- [ ] Saving over a version I have not seen asks first
- [ ] A file deleted elsewhere keeps its text in the tab, marked unsaved
- [ ] JazzPad's own saves never count as outside changes: the file is compared with what JazzPad last read or wrote, not with a timer or an "is saving" flag
- [ ] Reloading follows the same encoding and binary checks as opening; if the file can no longer be opened safely, the tab keeps its text and says why

### #11: Large files

Large code files and logs open, scroll and highlight smoothly. A file too big to open safely is refused with a clear message.

- [ ] Highlighting stays on for large files, and only what is near the screen is drawn
- [ ] Opening, typing, scrolling and jumping to the end are measured on generated files of increasing size, and the results are recorded in this ticket
- [ ] The size limit comes from those measurements
- [ ] A file above the limit is refused before it is read into memory, and the message gives the limit
- [ ] The window stays responsive while a large file opens
- [ ] A file with one extremely long line opens without freezing, even if it loses highlighting

### #12: Installer, file types and "Make default"

I install JazzPad normally, see its icons in Explorer, and make it the default from a button that opens Windows settings.

- [ ] An installer for the current user adds JazzPad to the Start menu with its icon
- [ ] The file types follow the table in the spec: default, "Open with" only, or not touched
- [ ] After JazzPad is confirmed as the default in Windows settings, .txt has the TXT icon, .log the LOG icon, and the other default types the CODE icon. Until then, types that have another default keep their old icon
- [ ] Installing does not change what .bat, .cmd, .vbs, .reg, .md, .html or .svg open with
- [ ] "Make default" opens JazzPad's page in Windows settings
- [ ] Double-clicking a file in Explorer opens it as a tab
- [ ] Uninstalling removes JazzPad's file types and icons
- [ ] Checked by hand on Windows 11, with the result written in this ticket

### #13: Menus, Diff switch and Help

I find every command quickly in short menus, compare two tabs with a switch, and look up shortcuts in a Help menu. This replaces the single menu of #4 and the Diff button of #8.

- [ ] The commands are in File, Edit, View and Help menus, with their shortcuts
- [ ] "Close JazzPad" is at the bottom of File and asks first; with unsaved files, only the warning about those appears
- [ ] "Close all tabs" warns once about unsaved files and leaves one empty tab
- [ ] Diff is an animated switch at the right of the title bar; it shows a Left and a Right box and the open tabs, and none is picked for me
- [ ] Help has a quick guide with every shortcut and a few tips
- [ ] "About JazzPad" shows the version and links to GitHub

### #14: One-click default, JazzPad File in the New menu, and file types when saving

I make JazzPad the default with one click, create a JazzPad file from Explorer's New menu, and pick the file type when I save.

- [ ] "Make default" takes every file type that has no chosen program yet, lists the ones that Windows protects, and offers to open JazzPad's page in Windows settings for those
- [ ] Uninstalling puts the earlier defaults back
- [ ] Explorer's New menu has "JazzPad File" with JazzPad's icon; it creates an empty `Untitled` in that folder and opens it
- [ ] The first save of that file asks for a name and type, and the empty `Untitled` goes away
- [ ] The save dialog lists the file types, starts with the one that fits, and adds the extension of the one picked; "All files" adds none

### #15: Check the syntax, tidy up JSON, and hard hats on every icon

I check a code or data file for mistakes when I ask for it, tidy up JSON, and tell the icons of JazzPad from those of JazzDocs by the hard hat.

- [ ] "Check" at the right of the title bar, and F7, look for mistakes only when asked, and never change or run the text
- [ ] It turns into a green tick or the number of problems, which are underlined and listed below the text; F8 goes to the next one
- [ ] JSON, YAML, TOML, XML, JavaScript and TypeScript are checked exactly by JazzPad, Python and PowerShell by the programs on this PC
- [ ] HTML, CSS, SCSS, Rust and PHP are checked roughly, and the panel says so; other languages cannot be checked
- [ ] "Tidy up JSON" indents a JSON file anew in one step of undo, and leaves one with mistakes alone
- [ ] The TXT, LOG and CODE icons show Jazz with his hard hat
