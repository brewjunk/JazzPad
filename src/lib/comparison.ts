import { nameOfFormat } from "./ipc";
import { nameOfLineEnding, sameLineEndings } from "./lineEndings";
import type { OpenFile } from "./openFile.svelte";

/** The two tabs in Diff mode. */
export interface Comparison {
  left: OpenFile;
  right: OpenFile;
}

/** The differences that comparing the texts does not show, in words for the user. */
export function hiddenDifferences({ left, right }: Comparison): string[] {
  const notes: string[] = [];
  const compare = (what: string, a: string, b: string) => {
    if (a !== b) notes.push(`${what}: ${a} on the left, ${b} on the right.`);
  };
  compare("The encoding differs", nameOfFormat(left.format), nameOfFormat(right.format));

  const [a, b] = [left.version, right.version];
  // A text of one line has no line endings.
  if (a.doc.lines === 1 || b.doc.lines === 1) return notes;
  const kinds = ({ lineEndings }: OpenFile) => lineEndings.map(nameOfLineEnding).sort().join(" and ");
  if (kinds(left) !== kinds(right)) compare("The line endings differ", kinds(left), kinds(right));
  else if (left.lineEndings.length > 1) {
    if (!a.doc.eq(b.doc)) {
      notes.push("Both sides mix line endings. Diff mode does not compare those line by line.");
    } else if (!sameLineEndings(a.endings, b.endings)) {
      notes.push("Both sides mix line endings, but not in the same lines.");
    }
  }
  return notes;
}
