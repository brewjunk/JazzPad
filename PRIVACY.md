# Privacy

**In effect from:** 31 December 2026, for JazzPad 1.0.0 and later

JazzPad is a text editor for Windows, published by brewjunk. This page says what it does with your information.

## In short

- JazzPad has no accounts, advertising, analytics or telemetry.
- It does not send your files, their names or anything else to us. We have no servers that could receive them.
- Everything it stores stays in your Windows user profile, on your PC.

## What JazzPad stores on your PC

JazzPad opens and saves the files that you choose. Beside those, it keeps its own data in `%LOCALAPPDATA%\com.jazzpad.app`:

| What | Why |
|---|---|
| `settings.json`: the light or dark theme, if you picked one | To remember it |
| `tabs.json`: the locations of the files in your tabs | To open them again next time |
| `recovery`: the text of tabs with unsaved changes, and the location of the file | To give you unsaved work back after a crash or power cut |
| Data of Microsoft Edge WebView2, such as cached files | To show the window |

- A recovery copy is deleted once you save the work or decide not to keep it. A copy that turns out to be damaged stays in the folder, because some of its text may still be of use to you.
- **These files are not encrypted.** Anyone who can use your Windows account can read them, including unsaved text such as passwords that you typed.
- While JazzPad saves a file, the new version is briefly beside it under a temporary name.
- The installer, and "Make default", write to the Windows registry which file types JazzPad opens. Uninstalling removes that.

Windows itself may also remember recently used files. That is up to your Windows settings.

## When something leaves your PC

JazzPad has no code that connects to the internet, and it does not look for updates. These things can still involve others:

- **Links:** "Report a bug" and "GitHub" in About JazzPad open GitHub in your browser, only when you click them. GitHub's own privacy policy applies there.
- **WebView2:** JazzPad shows its window with this part of Windows, made by Microsoft. Microsoft may collect diagnostic data from it, under the [Microsoft Privacy Statement](https://aka.ms/privacy). You can limit this in Windows under **Settings > Privacy & security > Diagnostics & feedback**.
- **Installing:** if a PC does not have WebView2 yet, the installer downloads it from Microsoft. Windows 11 already has it.
- **Downloading** JazzPad from GitHub: GitHub handles that under its own privacy policy.
- **Cloud and network folders:** a file that you save in one, such as OneDrive, is handled by that service.

**Check** hands the text of a Python or PowerShell file to Python or Windows PowerShell on your own PC. They read it without running it, and it is not written to disk for that.

## Deleting your data

Close JazzPad and delete the folder `%LOCALAPPDATA%\com.jazzpad.app`. This also deletes unsaved work that was waiting to be recovered. The uninstaller of the `.exe` version can do it for you. The `.msi` version leaves the folder. Neither deletes your own files.

## Changes and questions

If this changes, this page and its date will too. Earlier versions are in the [history of this page](https://github.com/brewjunk/JazzPad/commits/main/PRIVACY.md).

Questions are welcome in the [issues](https://github.com/brewjunk/JazzPad/issues). They are public, so please leave out anything personal.
