import { diff } from "@codemirror/merge";
import type { ChangeSpec, Text } from "@codemirror/state";

/** Beyond these, whole parts count as changed. */
const EFFORT = { scanLimit: 500, timeout: 200 };

/** What turns `before` into `after`. The cursor and scroll position stay with the text around them. */
export function changeBetween(before: Text, after: Text): ChangeSpec {
  const [a, b] = [before.toString(), after.toString()];
  // Most changes are in one place, or at the end of a log. This finds them in any length of text.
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
  return diff(a.slice(start, a.length - end), b.slice(start, b.length - end), EFFORT).map(
    ({ fromA, toA, fromB, toB }) => ({
      from: start + fromA,
      to: start + toA,
      insert: after.slice(start + fromB, start + toB),
    }),
  );
}
