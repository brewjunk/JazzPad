# JazzPad

A simple text and script editor for Windows, with syntax highlighting and the look of JazzDocs.

Being built. See [the spec](docs/SPEC.md).

## Working on it

You need Node.js, Rust and the Visual Studio C++ build tools.

| Command | What it does |
|---|---|
| `npm install` | Gets the packages, once |
| `npm run tauri dev` | Runs the app |
| `npm run verify` | Runs every check |
| `npm run tauri build -- --no-bundle` | Builds `src-tauri/target/release/jazzpad.exe` |
| `npm run tauri build` | Builds the installer too, in `src-tauri/target/release/bundle/nsis` |
