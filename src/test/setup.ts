import "@testing-library/jest-dom/vitest";

// CodeMirror measures text, which jsdom cannot do.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
