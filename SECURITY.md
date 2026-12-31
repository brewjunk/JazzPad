# Security

## Reporting a security problem

Please do not put the details in a public issue. [Open an issue](https://github.com/brewjunk/JazzPad/issues/new) that only says you have found a security problem, and we will arrange a private way to send the rest.

Fixes go into the newest version. Older versions do not get updates, and JazzPad does not update itself, so please look at the [releases](https://github.com/brewjunk/JazzPad/releases) now and then.

## How JazzPad protects you

- **It never runs your files.** Opening, colouring and checking a script only read it. For Python and PowerShell, Check passes the text to the program on your PC that knows the language, which reads it without running it. Python is started apart from your own settings and folders, and PowerShell without your profile. PowerShell does not get to see which modules a script names, because it would look for them, even on another computer.
- **Scripts stay scripts.** JazzPad does not become the default for `.bat`, `.cmd`, `.vbs` and `.reg` files, and does not change what a double-click on them does.
- **Your files stay whole.** A file is opened only if it can be written back exactly as it was. When saving, the new version is written in full before it takes the place of the old one, so a crash or a full disk does not leave half a file. A file that another program has changed is not overwritten without asking.
- **It has no internet connection of its own.** There is no code that connects to anything, and the window is not allowed to load anything from the internet. The only web pages that JazzPad can open are its own two on GitHub, in your browser.
- **The window can do little by itself.** It can only ask the part of JazzPad that handles files for a fixed list of things. It cannot start programs of its choice.
- **No administrator rights** are needed to run JazzPad, or to install it from the `.exe`. Only the `.msi` needs them, because it installs for everyone on the PC.

## What it does not protect against

- **The installers are not code-signed**, so Windows cannot confirm who made them and shows a warning. Compare the checksum, as described below.
- **JazzPad's own data is not encrypted**, including unsaved text that is kept for recovery. See [PRIVACY.md](PRIVACY.md).
- **It can change any file that you can.** There is no sandbox around it.
- **Python** is the one that Windows finds under the name `python`. If something harmful has taken that name on your PC, Check would start it.
- JazzPad is a small project. It has automated tests, but no outside security review.

## Fixed problems

- **1.0.1:** in 1.0.0, Check on a PowerShell file from someone else could make Windows contact a computer that the file names, and possibly try to sign in there. Opening such a file did not. If you have 1.0.0, please install the newest version.

## Checking a download

Each [release](https://github.com/brewjunk/JazzPad/releases) lists the SHA-256 checksums of its installers. In PowerShell, compare yours:

```powershell
Get-FileHash .\JazzPad_1.0.1_x64-setup.exe
```

If it differs, do not run the file, and download it again from the releases page.
