export function isEditorTextEntryTarget(target) {
  return typeof Element !== "undefined" && target instanceof Element && Boolean(
    target.isContentEditable || target.closest(
      "input, textarea, select, [contenteditable='true'], [contenteditable=''], [contenteditable='plaintext-only'], [role='textbox'], audio[controls], video[controls]",
    ),
  );
}

// Clip buttons retain focus after selection. Delete must run before the general
// interactive-control guard used for Space, which should still activate buttons.
export function createEditorDeleteKeyHandler({ hasSelection, deleteSelection, isBlockedByModal = isEditorShortcutBlockedByModal }) {
  return (event) => {
    if (!hasSelection || event.defaultPrevented || event.isComposing || event.repeat
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      || !["Delete", "Backspace"].includes(event.key)
      || isEditorTextEntryTarget(event.target) || isBlockedByModal()) return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    deleteSelection();
    return true;
  };
}

export function isEditorInteractiveTarget(target) {
  return target instanceof Element && Boolean(target.closest(
    "button, a, [role='button'], [role='menuitem'], [role='menuitemradio'], [role='slider']",
  ));
}

export function isEditorShortcutBlockedByModal() {
  if (typeof document === "undefined") return false;
  const modal = document.querySelector("dialog[open], [role='dialog']");
  if (!modal) return false;
  if (modal.matches(".preview-stage.is-focus-preview")) return false;
  return true;
}

export function releasePointerActivatedFocus(event) {
  if (event?.detail > 0) event.currentTarget?.blur?.();
}

export function getPrimaryShortcutModifier() {
  if (typeof navigator === "undefined") return "Ctrl";
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl";
}

export function formatShortcutLabel(label, shortcut) {
  return shortcut ? `${label} · ${shortcut}` : label;
}
