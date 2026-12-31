//! What the programs on this PC say about a text, and that they do not run it.
#![cfg(windows)]

use jazzpad_lib::syntax::{check, Problem, Tool};

/// What each problem marks, counted as JavaScript does.
fn marked(text: &str, problems: &[Problem]) -> Vec<String> {
    let units: Vec<u16> = text.encode_utf16().collect();
    problems.iter().map(|p| String::from_utf16_lossy(&units[p.from..p.to.min(units.len())])).collect()
}

#[test]
fn powershell_finds_mistakes_and_runs_nothing() {
    let folder = tempfile::tempdir().unwrap();
    let trace = folder.path().join("trace");
    let harmless = format!("# é 😀\nSet-Content -Path '{}' -Value ran\n", trace.display());
    assert_eq!(check(Tool::PowerShell, &harmless), Some(vec![]));

    let module = folder.path().join("m.psm1");
    std::fs::write(&module, &harmless).unwrap();
    let using = format!("using module '{}'\nclass A : FromThere {{ }}\n", module.display());
    assert_eq!(check(Tool::PowerShell, &using), Some(vec![]));
    assert!(!trace.exists());

    let broken = "# é 😀\nif ($a {\n  1\n}\n";
    let problems = check(Tool::PowerShell, broken).unwrap();
    assert!(!problems.is_empty() && problems[0].from >= "# é 😀\nif ($a".encode_utf16().count(), "{problems:?}");
}

#[test]
fn python_finds_mistakes_and_runs_nothing() {
    let folder = tempfile::tempdir().unwrap();
    let trace = folder.path().join("trace");
    let harmless = format!("# é 😀\nopen(r'{}', 'w').write('ran')\n", trace.display());
    let Some(problems) = check(Tool::Python, &harmless) else {
        eprintln!("Python is not on this PC, so this was not tested.");
        return;
    };
    assert_eq!(problems, []);
    assert!(!trace.exists());

    let broken = "s = '😀'\nx = '😀' $ 1\n";
    let problems = check(Tool::Python, broken).unwrap();
    assert_eq!(marked(broken, &problems), ["$"], "{problems:?}");
    assert_eq!(check(Tool::Python, "return 1\n").unwrap().len(), 1);
    assert_eq!(check(Tool::Python, "a = '''\n").unwrap().len(), 1);
}
