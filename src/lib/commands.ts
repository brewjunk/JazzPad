export interface Command {
  label: string;
  /** As the menu shows it, such as "Ctrl+Shift+S". It is also what triggers the command. */
  shortcut: string;
  /** Other ways to type the shortcut, which the menu does not show. */
  aliases?: string[];
  isDisabled?: boolean;
  run: () => void;
}

export interface Menu {
  name: string;
  /** The menu shows a line between them. */
  groups: Command[][];
}

/** The shortcut a key press stands for, written as in `Command`. */
export function shortcutOf(event: KeyboardEvent): string {
  const { key } = event;
  return [
    event.ctrlKey && "Ctrl",
    event.altKey && "Alt",
    event.shiftKey && "Shift",
    key.length === 1 ? key.toUpperCase() : key.replace(/^Arrow/, ""),
  ]
    .filter(Boolean)
    .join("+");
}
