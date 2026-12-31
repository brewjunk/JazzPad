# JazzPad

A simple text and script editor for Windows, with syntax highlighting and the look of [JazzDocs](https://github.com/brewjunk/JazzDocs).

It opens any text or script file, colours it properly and saves it without changing anything you did not type.

- **Tabs** in one window, which come back the next time you start JazzPad
- **Highlighting** for most programming, data and settings files, also in large ones
- **Brackets:** the pair around the cursor lights up
- **Diff mode** compares two open tabs side by side
- **Check** looks for mistakes in the syntax of JSON, YAML, TOML, XML, JavaScript, TypeScript, Python, PowerShell and a few more, only when you ask
- **Find and replace**, go to line, word wrap, zoom, light and dark themes
- **Safe:** keeps encodings and line endings, warns before unsaved work is lost, and recovers it after a crash

It is an editor and nothing more: no accounts, AI, plugins or telemetry. [The spec](docs/SPEC.md) says what JazzPad is and is not.

## Download

Get JazzPad for 64-bit Windows from [GitHub Releases](https://github.com/brewjunk/JazzPad/releases/latest). Pick one of the two installers:

| Installer | For |
|---|---|
| `JazzPad_…_x64-setup.exe` | **Most people.** Installs for you alone and needs no administrator rights |
| `JazzPad_…_x64_en-US.msi` | Installs for everyone on the PC and needs administrator rights |

Do not install both. To change from one to the other, uninstall JazzPad first.

JazzPad does not update itself. To update, close it and run the newest installer of the same kind. Your settings and tabs stay.

### Windows shows a warning?

That is expected. The installers are not code-signed, so Windows does not recognise the publisher.

1. If your browser blocks the download, choose **Keep**.
2. Open the installer. On **"Windows protected your PC"**, click **More info**.
3. Click **Run anyway**.

Only download JazzPad from the releases page above. Each release lists the SHA-256 checksums of its files, and [SECURITY.md](SECURITY.md) says how to compare them.

### Open files with JazzPad

Installing does not change which program opens your files. In JazzPad, choose **Help > Make default** to use it for text, logs, data and code files. Windows protects types for which you have already chosen a program. JazzPad lists those and opens the page in Windows settings where you can change them.

## Privacy and security

JazzPad does not collect anything, and your files stay on your PC. See [PRIVACY.md](PRIVACY.md) for what it stores and where, and [SECURITY.md](SECURITY.md) for how it protects your files and how to report a problem.

## Working on it

You need Windows, [Node.js](https://nodejs.org/) 22 or later, [Rust](https://rustup.rs/) and the Visual Studio C++ build tools.

| Command | What it does |
|---|---|
| `npm install` | Gets the packages, once |
| `npm run tauri dev` | Runs the app |
| `npm run verify` | Runs every check |
| `npm run tauri build -- --no-bundle` | Builds `src-tauri/target/release/jazzpad.exe` |
| `npm run tauri build` | Builds both installers too, in `src-tauri/target/release/bundle` |

GitHub runs every check on each change to `main`. It also builds both installers, and installs and uninstalls each of them on a clean Windows.

Found a mistake or missing something? [Open an issue](https://github.com/brewjunk/JazzPad/issues).
