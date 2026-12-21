// The facts src/style.css shares with the code, which only comments kept in step: the dark theme's
// tokens, written once for the OS preference and once for the header toggle, and the width at which
// a Dandiset's pane moves under its list.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { NARROW } from "../../src/ui/dandiset";

const css = readFileSync(resolve(process.cwd(), "src/style.css"), "utf-8");

/** The declarations of the first rule whose selector is `selector`, comments and blank lines aside. */
function declarations(selector: string): string[] {
  const start = css.indexOf(`${selector} {`);
  expect(start).toBeGreaterThan(-1);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return body
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

describe("src/style.css", () => {
  it("gives the dark theme the same tokens from the OS preference as from the toggle", () => {
    const fromPreference = declarations(':root:not([data-theme="light"])');
    expect(fromPreference.length).toBeGreaterThan(0);
    expect(declarations(':root[data-theme="dark"]')).toEqual(fromPreference);
  });

  it("stacks a Dandiset's pane under its list at the width the page reads as narrow", () => {
    expect(css).toContain(`@media ${NARROW}`);
  });
});
