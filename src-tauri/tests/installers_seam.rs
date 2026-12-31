//! The two installers register the same file types.

use std::collections::BTreeSet;

const EXE: &str = include_str!("../installer/hooks.nsh");
const MSI: &str = include_str!("../installer/file-types.wxs");

/// The types in a macro of hooks.nsh, without the dot.
fn in_exe(list: &str) -> BTreeSet<&'static str> {
    let start = EXE.find(&format!("!macro {list} ACTION")).unwrap();
    let lines = EXE[start..].lines().skip(1).take_while(|line| !line.starts_with("!macroend"));
    lines.map(|line| line.split('"').nth(1).unwrap().trim_start_matches('.')).collect()
}

fn in_msi(list: &str) -> BTreeSet<&'static str> {
    let line = MSI.lines().find(|line| line.starts_with(&format!("<?define {list} = "))).unwrap();
    line.split(" = ").nth(1).unwrap().trim_end_matches(" ?>").split(';').collect()
}

#[test]
fn both_installers_register_the_same_types() {
    let mut code = in_exe("EachDefaultType");
    assert!(code.remove("txt") && code.remove("log"));
    assert_eq!(in_msi("CodeTypes"), code);
    assert_eq!(in_msi("OpenWithTypes"), in_exe("EachOpenWithType"));
}
