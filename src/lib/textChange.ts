import type { ChangeSpec, Text } from "@codemirror/state";

/** What turns `before` into `after`, leaving alone what both start and end with. */
export function changeBetween(before: Text, after: Text): ChangeSpec {
  const [a, b] = [before.toString(), after.toString()];
  const shorter = Math.min(a.length, b.length);
  let start = 0;
  while (start < shorter && a.charCodeAt(start) === b.charCodeAt(start)) start += 1;
  let end = 0;
  while (
    end < shorter - start &&
    a.charCodeAt(a.length - 1 - end) === b.charCodeAt(b.length - 1 - end)
  ) {
    end += 1;
  }
  return { from: start, to: a.length - end, insert: after.slice(start, b.length - end) };
}
