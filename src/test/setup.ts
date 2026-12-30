import "@testing-library/jest-dom/vitest";
import { beforeEach } from "vitest";
import { useWindowsTheme } from "./theme";

beforeEach(() => useWindowsTheme("light"));

// CodeMirror measures text, which jsdom cannot do.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
