import { StreamLanguage } from "@codemirror/language";

/** Languages that CodeMirror does not have. They only colour, line by line. */

const BATCH_KEYWORDS =
  /^(?:call|cd|chdir|cls|copy|defined|del|do|echo|else|endlocal|equ|errorlevel|exist|exit|for|geq|goto|gtr|if|in|leq|lss|md|mkdir|move|neq|not|pause|popd|pushd|rd|ren|rmdir|set|setlocal|shift|start|title|type)(?![\w-])/i;

export const batch = StreamLanguage.define<{ commandStart: boolean }>({
  name: "batch",
  startState: () => ({ commandStart: true }),
  token(stream, state) {
    if (stream.sol()) state.commandStart = true;
    if (stream.eatSpace()) return null;
    const { commandStart } = state;
    if (commandStart && stream.match(/^@/)) return "meta";
    state.commandStart = false;
    if (commandStart && (stream.match(/^rem(?![\w-]).*/i) || stream.match(/^::.*/))) {
      return "comment";
    }
    if (commandStart && stream.match(/^:[^\s:]+/)) return "labelName";
    if (stream.match(/^%(?:%?~?[a-z]*[a-z0-9*]|[^%\s]+%)/i) || stream.match(/^![^!\s]+!/)) {
      return "variableName.special";
    }
    if (stream.match(/^"[^"]*"?/)) return "string";
    if (stream.match(/^[&|()]+/)) {
      state.commandStart = true;
      return "operator";
    }
    if (stream.match(BATCH_KEYWORDS)) return "keyword";
    if (stream.match(/^\d+(?!\w)/)) return "number";
    if (!stream.match(/^[\w-]+/)) stream.next();
    return null;
  },
  languageData: { commentTokens: { line: "REM " } },
});

const MAKE_DIRECTIVES =
  /^(?:-?include|sinclude|define|endef|export|unexport|override|private|vpath|undefine|ifeq|ifneq|ifdef|ifndef|else|endif)(?![\w-])/;

export const makefile = StreamLanguage.define<{ recipe: boolean }>({
  name: "makefile",
  startState: () => ({ recipe: false }),
  token(stream, state) {
    if (stream.sol()) state.recipe = stream.peek() === "\t";
    const lineStart = stream.sol();
    if (stream.eatSpace()) return null;
    if (stream.match(/^#.*/)) return "comment";
    if (stream.match(/^\$(?:\([^()]*\)|\{[^{}]*\}|\$?[\w@<^?*%+|])/)) return "variableName.special";
    if (stream.match(/^"[^"]*"?/) || stream.match(/^'[^']*'?/)) return "string";
    if (!state.recipe) {
      if (stream.match(MAKE_DIRECTIVES)) return "keyword";
      if (stream.match(/^[\w.-]+(?=\s*(?:[:?+!]|::)?=)/)) return "variableName.definition";
      if (lineStart && stream.match(/^[^\s:=#$]+(?=[^:=#]*:)/)) return "labelName";
      if (stream.match(/^(?:[:?+!]|::)?=/) || stream.match(/^::?/)) return "operator";
    }
    if (!stream.match(/^[\w.-]+/)) stream.next();
    return null;
  },
  languageData: { commentTokens: { line: "#" } },
});
