import { ensureSyntaxTree, forceParsing, syntaxTreeAvailable } from "@codemirror/language";
import { type EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";

/** How long one step may hold up typing, and the pause after it, in milliseconds. */
const STEP = 25;
const PAUSE = 10;

/**
 * Colours what is on screen however far down it is. CodeMirror itself gives up after 3 seconds of
 * work, which leaves the end of a large code file plain.
 */
export const keepColouring = ViewPlugin.fromClass(
  class {
    #timer: ReturnType<typeof setTimeout> | undefined;

    constructor(private readonly view: EditorView) {
      this.#schedule();
    }

    update(_: ViewUpdate) {
      this.#schedule();
    }

    destroy() {
      clearTimeout(this.#timer);
    }

    #schedule() {
      const { state, viewport } = this.view;
      if (this.#timer !== undefined || syntaxTreeAvailable(state, viewport.to)) return;
      this.#timer = setTimeout(() => {
        this.#timer = undefined;
        const { state, viewport } = this.view;
        // Only a finished step is worth drawing.
        if (ensureSyntaxTree(state, viewport.to, STEP)) forceParsing(this.view, viewport.to, STEP);
        else this.#schedule();
      }, PAUSE);
    }
  },
);
