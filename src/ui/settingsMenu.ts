// A gear's settings as a menu: its button drops the panel down or folds it away, and a click anywhere
// else or Escape folds it away too, Escape handing the focus back to the button.

export interface SettingsMenu {
  /** Drops the panel down, or folds it away. */
  setOpen(open: boolean): void;
  isOpen(): boolean;
}

export function createSettingsMenu(
  button: HTMLButtonElement,
  panel: HTMLElement,
  doc: Document = document,
): SettingsMenu {
  let open = false;

  function setOpen(next: boolean): void {
    open = next;
    panel.hidden = !next;
    button.setAttribute("aria-expanded", String(next));
  }

  button.addEventListener("click", () => setOpen(!open));
  doc.addEventListener("click", (event) => {
    if (!open || !(event.target instanceof Node)) return;
    if (!panel.contains(event.target) && !button.contains(event.target)) setOpen(false);
  });
  doc.addEventListener("keydown", (event) => {
    if (!open || event.key !== "Escape") return;
    setOpen(false);
    button.focus();
  });

  setOpen(false);
  return { setOpen, isOpen: () => open };
}
