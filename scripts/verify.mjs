// Runs every check: `npm run verify`. The window and the file engine are checked at the same time.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

const CARGO = "--manifest-path src-tauri/Cargo.toml";
const checks = [
  ["Type check", "npm run -s check"],
  ["Window tests", "npm run -s test"],
  // One after the other, because they wait for the same build folder.
  [
    "Rust lint and file engine tests",
    `cargo clippy ${CARGO} --all-targets -- -D warnings && cargo test ${CARGO}`,
  ],
];

// Tauri refuses to compile without this folder, which a fresh copy does not have yet.
mkdirSync("dist", { recursive: true });

function run([name, command]) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, { shell: true });
    let output = "";
    child.stdout.on("data", (data) => (output += data));
    child.stderr.on("data", (data) => (output += data));
    child.on("close", (code) => {
      const seconds = ((Date.now() - started) / 1000).toFixed(0);
      console.log(`\n==> ${name}: ${code === 0 ? "passed" : "FAILED"} (${seconds} s)\n${output.trim()}`);
      resolve(code === 0);
    });
  });
}

const results = await Promise.all(checks.map(run));
const passed = results.every(Boolean);
console.log(passed ? "\nAll checks passed." : "\nSome checks failed.");
process.exitCode = passed ? 0 : 1;
