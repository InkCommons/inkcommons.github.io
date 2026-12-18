// Globals that the site's classic scripts define on window. Declarations
// only: nothing here is loaded by the browser.

// Loose on purpose: callers are unchecked JavaScript.
type InkCommonsLanguage = "en" | "fr";
type InkCommonsMessage = string | ((vars: Record<string, any>) => string);

interface InkCommonsI18n {
  /** Language in use. */
  readonly lang: string;
  /** "system", "en" or "fr". */
  readonly preference: string;
  /** "language:key" entries looked up but not found. */
  readonly missing: Set<string>;
  add(entries: Partial<Record<InkCommonsLanguage, Record<string, InkCommonsMessage>>>): void;
  t(name: string, vars?: Record<string, any>): string;
  text(name: string, english: string): string;
  set(element: Element, value: string | (() => string) | null, slot?: string): void;
  number(value: number, options?: Record<string, any>): string;
  translate(scope?: Document | Element): void;
  has(language: string, name: string): boolean;
  keys(language: string): string[];
}

/** Defined by lang.js. */
interface Window {
  InkCommonsI18n: InkCommonsI18n;
}
