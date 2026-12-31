//! Asks programs on this PC whether a text is correct. They read it and never run it.

use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tool {
    Python,
    PowerShell,
}

/// The positions count as JavaScript does: in UTF-16 units, from the start of the text.
#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub struct Problem {
    pub from: usize,
    pub to: usize,
    pub message: String,
}

const TIME_LIMIT: Duration = Duration::from_secs(10);

/// `compile` turns the text into code without running any of it.
const PYTHON: &str = r"
import sys, json, warnings
warnings.simplefilter('ignore')
text = sys.stdin.buffer.read().decode('utf-8')
units = lambda part: len(part.encode('utf-16-le', 'surrogatepass')) // 2
found = []
try:
    compile(text, 'file', 'exec', dont_inherit=True)
except SyntaxError as error:
    lines = text.split('\n')
    def position(line, column):
        line = min(max(line or 1, 1), len(lines))
        return units('\n'.join(lines[:line - 1] + [''])) + units(lines[line - 1][:max((column or 1) - 1, 0)])
    start = position(error.lineno, error.offset)
    end = position(getattr(error, 'end_lineno', None) or error.lineno, getattr(error, 'end_offset', None) or 0)
    found.append({'from': start, 'to': max(end, start + 1), 'message': error.msg[:1].upper() + error.msg[1:]})
except ValueError as error:
    found.append({'from': 0, 'to': 1, 'message': str(error)})
sys.stdout.buffer.write(json.dumps(found).encode('utf-8'))
";

/// The parser looks for what `using module`, `using assembly` and a `Configuration` name, even on
/// another computer, where Windows may then try to sign in. So it does not get to see them. The
/// usual lines become comments. For every other way to write them, the words themselves change, also
/// where they mean something else: a name of the same length leaves the syntax and the positions as
/// they are. Types that come from there are then unknown, which says nothing about the syntax.
const POWERSHELL: &str = r"
$ErrorActionPreference = 'Stop'
$reader = New-Object IO.StreamReader([Console]::OpenStandardInput(), (New-Object Text.UTF8Encoding $false))
$text = $reader.ReadToEnd()
$text = [regex]::Replace($text, '(?im)^[ \t]*using[ \t]+(module|assembly)\b[^\n]*', { param($m) '#' + (' ' * ($m.Length - 1)) })
$anyCase = [Text.RegularExpressions.RegexOptions]'IgnoreCase, CultureInvariant'
$text = [regex]::Replace($text, 'using(?![ \t]+namespace\b)', 'uzing', $anyCase)
$text = [regex]::Replace($text, 'configuration', 'configuratiom', $anyCase)
$tokens = $null; $errors = $null
[void][Management.Automation.Language.Parser]::ParseInput($text, [ref]$tokens, [ref]$errors)
$found = @($errors | Where-Object { $_.ErrorId -ne 'TypeNotFound' } | Select-Object -First 100 | ForEach-Object {
  [pscustomobject]@{ from = $_.Extent.StartOffset; to = $_.Extent.EndOffset; message = $_.Message -replace 'uzing', 'using' -replace 'configuratiom', 'configuration' } })
$bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -Compress -InputObject $found))
[Console]::OpenStandardOutput().Write($bytes, 0, $bytes.Length)
";

/// `None` if the program is not on this PC, or gives no answer that makes sense.
pub fn check(tool: Tool, text: &str) -> Option<Vec<Problem>> {
    let mut command = match tool {
        Tool::Python => {
            let mut command = Command::new("python");
            // Isolated: nothing from the folder or the settings of the user.
            command.args(["-I", "-c", PYTHON]);
            command
        }
        Tool::PowerShell => {
            let mut command =
                Command::new(system_folder().join(r"System32\WindowsPowerShell\v1.0\powershell.exe"));
            command.args(["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", POWERSHELL]);
            command
        }
    };
    serde_json::from_slice(&answer(&mut command, text)?).ok()
}

fn system_folder() -> PathBuf {
    std::env::var_os("SystemRoot").map_or_else(|| PathBuf::from(r"C:\Windows"), PathBuf::from)
}

/// What the program writes when it gets `text`.
fn answer(command: &mut Command, text: &str) -> Option<Vec<u8>> {
    // Not the folder of the file, where a program of the same name might lie.
    let folder = system_folder();
    if Path::is_dir(&folder) {
        command.current_dir(folder);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child =
        command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
    let (mut input, mut output) = (child.stdin.take()?, child.stdout.take()?);
    let text = text.to_owned();
    // Both at the same time, because either side waits once a pipe is full.
    std::thread::spawn(move || input.write_all(text.as_bytes()));
    let reader = std::thread::spawn(move || {
        let mut answer = Vec::new();
        output.read_to_end(&mut answer).map(|_| answer)
    });
    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => break,
            Ok(None) if started.elapsed() < TIME_LIMIT => std::thread::sleep(Duration::from_millis(10)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
    reader.join().ok()?.ok()
}
