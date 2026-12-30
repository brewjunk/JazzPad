import type { Theme } from "../lib/ipc";

// jsdom does not know media queries. This one stands for `prefers-color-scheme: dark`.
const dark = Object.assign(new EventTarget(), { matches: false });
window.matchMedia = () => dark as unknown as MediaQueryList;

/** What the web view does when Windows, or JazzPad itself, changes the theme. */
export function useWindowsTheme(theme: Theme) {
  dark.matches = theme === "dark";
  dark.dispatchEvent(new Event("change"));
}
