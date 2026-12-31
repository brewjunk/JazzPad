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

/// Nothing answers at this address, which is reserved for examples. Looking for it takes PowerShell
/// longer than JazzPad waits, or gives a problem.
#[test]
fn powershell_does_not_look_for_what_a_text_names() {
    let module = r"'\\192.0.2.1\share\m.psm1'";
    let texts = [
        format!("using module {module}\n"),
        format!("<# x #>using module {module}\n"),
        format!("using namespace System; USING MODULE {module}\n"),
        format!("using namespace System\rusing module {module}\n"),
        format!("using `\nmodule {module}\n"),
        format!("using <# x #> module @{{ ModuleName = {module}; ModuleVersion = '1.0' }}\n"),
        format!("<# x #>using assembly {module}\n"),
        format!("Configuration A {{\n  Import-DscResource -ModuleName {module}\n  Node x {{ }}\n}}\n"),
    ];
    std::thread::scope(|scope| {
        for text in &texts {
            scope.spawn(move || assert_eq!(check(Tool::PowerShell, text), Some(vec![]), "{text}"));
        }
    });

    // The rest of such a text is still checked, and the problems are where they belong.
    let broken = "using module A\nusing namespace System\nConfiguration A {\n  Node x { if ($a { } }\n}\n";
    let problems = check(Tool::PowerShell, broken).unwrap();
    assert_eq!(marked(broken, &problems[..1]), ["{"], "{problems:?}");
    assert_eq!(problems[0].from, broken.find("{ } }").unwrap());
    let problems = check(Tool::PowerShell, "1 configuration\n").unwrap();
    assert!(problems[0].message.contains("'configuration'"), "{problems:?}");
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
