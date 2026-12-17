import { afterEach, describe, expect, it } from "vitest";
import { Virtualizer } from "./index.js";
import { cleanupScroll } from "../../spec/browser/index.js";
import { render } from "../../spec/browser/react.js";
import { nextFrame, range } from "../../spec/utils.js";

afterEach(cleanupScroll);

// Fork delta 10. Rows measure taller than the estimate, so a hold that only
// trusted estimates would leave the newest row below the viewport.
const List = ({ startAtEnd }: { startAtEnd: boolean }) => (
  <div id="scroller" style={{ height: 200, overflowY: "auto" }}>
    <Virtualizer itemSize={10} startAtEnd={startAtEnd}>
      {range(100, (i) => (
        <div key={i} data-row={i} style={{ height: 30 + (i % 3) * 10 }}>
          {i}
        </div>
      ))}
    </Virtualizer>
  </div>
);

const newestShown = (root: HTMLElement) => {
  const scroller = root.querySelector("#scroller") as HTMLElement;
  const last = root.querySelector('[data-row="99"]') as HTMLElement | null;
  if (!last) return false;
  const s = scroller.getBoundingClientRect();
  const r = last.getBoundingClientRect();
  const item = last.parentElement as HTMLElement;
  return (
    getComputedStyle(item).visibility !== "hidden" &&
    r.bottom <= s.bottom + 1 &&
    r.bottom >= s.bottom - 1
  );
};

describe("startAtEnd (FORK-CHANGES.md delta 10)", () => {
  it("shows the measured newest row at the bottom without an imperative scroll", async () => {
    const root = render(<List startAtEnd />);
    // Sample right after the list's FIRST rendered frame. The loop resumes
    // inside that frame's rAF callbacks, before its layout and ResizeObserver
    // steps. A task queued there runs only after the frame has rendered.
    while (!root.querySelector("#scroller")) await nextFrame();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const scroller = root.querySelector("#scroller") as HTMLElement;
    expect(scroller.scrollTop).toBeGreaterThan(0);
    expect(
      Math.abs(
        scroller.scrollTop - (scroller.scrollHeight - scroller.clientHeight),
      ),
    ).toBeLessThanOrEqual(1);
    expect(newestShown(root)).toBe(true);
  });

  it("stays at the start without startAtEnd", async () => {
    const root = render(<List startAtEnd={false} />);
    await nextFrame();
    await nextFrame();
    expect((root.querySelector("#scroller") as HTMLElement).scrollTop).toBe(0);
    expect(newestShown(root)).toBe(false);
  });

  it("releases the end to a user scroll", async () => {
    const root = render(<List startAtEnd />);
    await nextFrame();
    await nextFrame();
    const scroller = root.querySelector("#scroller") as HTMLElement;
    const end = scroller.scrollTop;
    scroller.scrollTop = 100;
    for (let i = 0; i < 4; i++) await nextFrame();
    // Rows above the new position measure taller than estimated, so ordinary
    // anchoring may move it a little. It must not return to the end.
    expect(scroller.scrollTop).toBeLessThan(end / 2);
    expect(newestShown(root)).toBe(false);
  });
});
