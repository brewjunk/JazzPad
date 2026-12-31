import { describe, expect, it } from "vitest";
import { fileTypesFor } from "./fileTypes";
import { LANGUAGES } from "./languages";

const first = (name: string | null, language?: string) => {
  const picked = LANGUAGES.find((candidate) => candidate.name === language) ?? null;
  const { name: type, extensions } = fileTypesFor(name, picked)[0];
  return `${type}: ${extensions.join()}`;
};

describe("the types in the save dialog", () => {
  it.each([
    [null, undefined, "Text: txt"],
    [null, "Python", "Python: py"],
    [null, "Batch", "Batch: bat"],
    [null, "Haskell", "Haskell: hs"],
    [null, "Makefile", "All files: ,*"],
    ["a.YML", undefined, "YAML: yaml,yml"],
    ["a.tar.xyz", undefined, "XYZ: xyz"],
    ["LICENSE", undefined, "All files: ,*"],
  ])("start with what fits the name %s and the language %s", (name, language, expected) => {
    expect(first(name, language)).toBe(expected);
  });

  it("offer every type once, and all files at the end", () => {
    const types = fileTypesFor("a.py", null).map(({ name }) => name);
    expect(new Set(types).size).toBe(types.length);
    expect(types.at(-1)).toBe("All files");
    expect(types).toContain("Text");
  });
});
