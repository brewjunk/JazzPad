export interface Command {
  label: string;
  /** As the menu shows it, such as "Ctrl+Shift+S". It is also what triggers the command. */
  shortcut: string;
  run: () => void;
}

/** The shortcut a key press stands for, written as in `Command`. */
export function shortcutOf(event: KeyboardEvent): string {
  const { key } = event;
  return [
    event.ctrlKey && "Ctrl",
    event.altKey && "Alt",
    event.shiftKey && "Shift",
    key.length === 1 ? key.toUpperCase() : key,
  ]
    .filter(Boolean)
    .join("+");
}
