// @vitest-environment jsdom
// A gear's settings as a menu, against a hand-built button and panel: what drops them down and what
// folds them away.
import { beforeEach, describe, expect, it } from "vitest";
import { el } from "../../src/ui/dom";
import { createSettingsMenu } from "../../src/ui/settingsMenu";

function setup() {
  const button = el("button");
  const panel = el("div");
  const setting = el("button");
  panel.append(setting);
  const elsewhere = el("p");
  document.body.append(button, panel, elsewhere);
  const menu = createSettingsMenu(button, panel, document);
  return { button, panel, setting, elsewhere, menu };
}

beforeEach(() => {
  document.body.replaceChildren();
});

describe("a settings menu", () => {
  it("starts folded away, and its button drops it down and folds it away again", () => {
    const { button, panel, menu } = setup();
    expect(panel.hidden).toBe(true);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(menu.isOpen()).toBe(false);
    button.click();
    expect(panel.hidden).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(menu.isOpen()).toBe(true);
    button.click();
    expect(panel.hidden).toBe(true);
    expect(menu.isOpen()).toBe(false);
  });

  it("stays open on a click inside it, and folds away on a click anywhere else", () => {
    const { button, panel, setting, elsewhere } = setup();
    button.click();
    setting.click();
    expect(panel.hidden).toBe(false);
    elsewhere.click();
    expect(panel.hidden).toBe(true);
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("folds away on Escape alone, handing the focus back to its button", () => {
    const { button, panel, setting } = setup();
    button.click();
    setting.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(panel.hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(button);
  });

  it("leaves the focus where it is on Escape while folded away", () => {
    const { button, setting } = setup();
    setting.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.activeElement).toBe(setting);
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("is opened and closed from code as well", () => {
    const { panel, menu } = setup();
    menu.setOpen(true);
    expect(panel.hidden).toBe(false);
    menu.setOpen(false);
    expect(panel.hidden).toBe(true);
  });
});
