import assert from "node:assert/strict";
import test from "node:test";

import { getStoredLanguage } from "./i18n.js";

function withWindowLocalStorage(storedLanguage, run) {
  const previousWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem() {
        return storedLanguage;
      },
    },
  };

  try {
    run();
  } finally {
    if (previousWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = previousWindow;
    }
  }
}

test("defaults the interface language to Simplified Chinese", () => {
  withWindowLocalStorage(null, () => {
    assert.equal(getStoredLanguage(), "zh");
  });
});

test("keeps a valid saved interface language", () => {
  withWindowLocalStorage("en", () => {
    assert.equal(getStoredLanguage(), "en");
  });
});

test("falls back to Simplified Chinese for an invalid saved language", () => {
  withWindowLocalStorage("unknown", () => {
    assert.equal(getStoredLanguage(), "zh");
  });
});
