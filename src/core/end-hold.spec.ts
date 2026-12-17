import { describe, expect, it, vi } from "vitest";
import { createListLayout } from "./layouts/list.js";
import {
  ACTION_ITEM_RESIZE,
  ACTION_ITEMS_LENGTH_CHANGE,
  ACTION_MANUAL_SCROLL,
  ACTION_SCROLL,
  ACTION_USER_GESTURE,
  ACTION_VIEWPORT_RESIZE,
  createVirtualStore,
} from "./store.js";

vi.mock("./environment.js", () => ({
  isIOSWebKit: () => false,
  isWebKit: () => false,
}));

// Fork delta 10: startAtEnd holds the end of the list from the first measurement.
const held = (length: number, itemSize: number, startAtEnd = true) =>
  createVirtualStore(createListLayout(length, itemSize), 0, startAtEnd);

describe("end hold (FORK-CHANGES.md delta 10)", () => {
  it("places the first measured viewport at the end and renders the end range", () => {
    const store = held(100, 20);
    store.$update(ACTION_VIEWPORT_RESIZE, 200);
    expect(store._flushHeldEnd()).toBe(1800);
    expect(store._flushHeldEnd()).toBe(null);
    expect(store.$getScrollOffset()).toBe(1800);
    const [, end] = store.$getRange();
    expect(end).toBe(99);
  });

  it("keeps the end in view while rows measure and new rows append", () => {
    const store = held(100, 20);
    store.$update(ACTION_VIEWPORT_RESIZE, 200);
    store._flushHeldEnd();
    store.$update(ACTION_ITEM_RESIZE, [[99, 60]]);
    expect(store._flushHeldEnd()).toBe(1840);
    store.$update(ACTION_ITEMS_LENGTH_CHANGE, 101);
    expect(store._flushHeldEnd()).toBe(1860);
    // A resize that keeps the total writes nothing.
    store.$update(ACTION_ITEM_RESIZE, [[0, 20]]);
    expect(store._flushHeldEnd()).toBe(null);
  });

  it("keeps holding through the scroll event its own write produces", () => {
    const store = held(100, 20);
    store.$update(ACTION_VIEWPORT_RESIZE, 200);
    store._flushHeldEnd();
    store.$update(ACTION_SCROLL, 1800.4);
    store.$update(ACTION_ITEM_RESIZE, [[99, 60]]);
    expect(store._flushHeldEnd()).toBe(1840);
  });

  it.each([
    ["a scroll it did not write", ACTION_SCROLL, 900],
    ["a user gesture", ACTION_USER_GESTURE, true],
    ["an imperative scroll", ACTION_MANUAL_SCROLL, undefined],
  ] as const)("releases on %s", (_name, type, payload) => {
    const store = held(100, 20);
    store.$update(ACTION_VIEWPORT_RESIZE, 200);
    store._flushHeldEnd();
    store.$update(type as typeof ACTION_SCROLL, payload as number);
    const before = store.$getScrollOffset();
    store.$update(ACTION_ITEM_RESIZE, [[99, 60]]);
    expect(store._flushHeldEnd()).toBe(null);
    expect(store.$getScrollOffset()).toBe(before);
  });

  it("writes nothing for content shorter than the viewport", () => {
    const store = held(5, 20);
    store.$update(ACTION_VIEWPORT_RESIZE, 200);
    expect(store._flushHeldEnd()).toBe(null);
    expect(store.$getScrollOffset()).toBe(0);
  });

  it("does nothing without startAtEnd", () => {
    const store = held(100, 20, false);
    store.$update(ACTION_VIEWPORT_RESIZE, 200);
    expect(store._flushHeldEnd()).toBe(null);
    expect(store.$getScrollOffset()).toBe(0);
  });
});
