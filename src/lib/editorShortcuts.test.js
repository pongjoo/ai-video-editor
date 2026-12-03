import assert from "node:assert/strict";
import test from "node:test";
import * as shortcuts from "./editorShortcuts.js";

// Minimal DOM boundary: the production shortcut only asks ancestors about roles.
test("an open native dialog blocks timeline shortcuts without an explicit role", () => {
  const originalDocument = globalThis.document;
  globalThis.document = { querySelector: (selector) => selector.includes('dialog[open]') ? {matches: () => false} : null };
  try { assert.equal(shortcuts.isEditorShortcutBlockedByModal(), true); }
  finally { globalThis.document = originalDocument; }
});

class FocusTarget {
  constructor(selector = "") { this.selector = selector; }
  closest(query) { return query.split(", ").includes(this.selector) ? this : null; }
}

test("Delete and Backspace delete a selected clip even while its button keeps focus", () => {
  const originalElement = globalThis.Element;
  globalThis.Element = FocusTarget;
  try {
    const target = new FocusTarget("button");
    assert.equal(shortcuts.isEditorInteractiveTarget(target), true, "old blanket guard blocks clip buttons");
    let removed = 0;
    const handle = shortcuts.createEditorDeleteKeyHandler({
      hasSelection: true, deleteSelection: () => { removed += 1; }, isBlockedByModal: () => false,
    });
    for (const key of ["Delete", "Backspace"]) {
      let prevented = false;
      assert.equal(handle({ key, target, preventDefault() { prevented = true; }, stopImmediatePropagation() {} }), true);
      assert.equal(prevented, true);
    }
    assert.equal(removed, 2);
  } finally { globalThis.Element = originalElement; }
});

test("text entry, media controls, modal, composing, repeat, modifiers and empty selection are protected", () => {
  const originalElement = globalThis.Element;
  globalThis.Element = FocusTarget;
  try {
    let removed = 0;
    const options = { hasSelection: true, deleteSelection: () => { removed += 1; }, isBlockedByModal: () => false };
    const event = { key: "Delete", target: new FocusTarget(), preventDefault() { assert.fail("must not consume native key"); } };
    for (const selector of ["input", "textarea", "select", "[contenteditable='true']", "[contenteditable='']", "[contenteditable='plaintext-only']", "[role='textbox']", "audio[controls]", "video[controls]"]) {
      assert.equal(shortcuts.createEditorDeleteKeyHandler(options)({ ...event, target: new FocusTarget(selector) }), false, selector);
    }
    for (const guard of ["isComposing", "repeat", "altKey", "ctrlKey", "metaKey", "shiftKey", "defaultPrevented"]) {
      assert.equal(shortcuts.createEditorDeleteKeyHandler(options)({ ...event, [guard]: true }), false, guard);
    }
    assert.equal(shortcuts.createEditorDeleteKeyHandler({ ...options, hasSelection: false })(event), false);
    assert.equal(shortcuts.createEditorDeleteKeyHandler({ ...options, isBlockedByModal: () => true })(event), false);
    assert.equal(shortcuts.createEditorDeleteKeyHandler(options)({ ...event, key: "Space" }), false);
    assert.equal(removed, 0);
  } finally { globalThis.Element = originalElement; }
});
