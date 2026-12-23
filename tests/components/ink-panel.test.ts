import { fireEvent, render, screen, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import InkPanel from "@/components/patterns/InkPanel.svelte";
import {
  CONFIG_EVENT,
  FRAME_BUDGET_MS,
  CONTROL_GROUPS,
  RANGE_CONTROLS,
  RESTART_EVENT,
  STATS_EVENT,
} from "@/lib/ink-ambient/panel-controls";
import { DEFAULT_SIM_CONFIG } from "@/lib/ink-ambient/sim-config";

// Records every panel event, and opens the panel (jsdom has no matchMedia, so it starts collapsed).
async function setup() {
  const events: Array<{ type: string; detail: unknown }> = [];
  const record = (event: Event) =>
    events.push({ type: event.type, detail: (event as CustomEvent).detail });
  window.addEventListener(CONFIG_EVENT, record);
  window.addEventListener(RESTART_EVENT, record);
  cleanups.push(() => {
    window.removeEventListener(CONFIG_EVENT, record);
    window.removeEventListener(RESTART_EVENT, record);
  });
  const user = userEvent.setup();
  render(InkPanel);
  await user.click(screen.getByRole("button", { name: /controls/ }));
  return { events, user };
}

const cleanups: Array<() => void> = [];
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));

vi.stubGlobal("matchMedia", (query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
}));

describe("controls", () => {
  it("renders every control with a label and its current value", async () => {
    await setup();
    for (const control of RANGE_CONTROLS) {
      const input = screen.getByLabelText(
        new RegExp(control.label.replace(/[()]/g, "\\$&")),
      ) as HTMLInputElement;
      expect(input.type).toBe("range");
      expect(Number(input.value)).toBeCloseTo(DEFAULT_SIM_CONFIG[control.key] as number);
      expect(input.closest("div")!.querySelector("[data-value]")!.textContent).toBe(
        String(Number((DEFAULT_SIM_CONFIG[control.key] as number).toFixed(2))),
      );
    }
    expect(screen.getByLabelText(/object cap/)).toBeTruthy();
    expect(screen.getByLabelText(/^seed$/)).toBeTruthy();
  });

  it("each control dispatches its key", async () => {
    const { events } = await setup();
    for (const control of RANGE_CONTROLS) {
      const input = screen.getByLabelText(new RegExp(control.label.replace(/[()]/g, "\\$&")));
      await fireEvent.input(input, { target: { value: String(control.max) } });
      expect(events.at(-1)).toEqual({ type: CONFIG_EVENT, detail: { [control.key]: control.max } });
    }
    await fireEvent.input(screen.getByLabelText(/object cap/), { target: { value: "40" } });
    expect(events.at(-1)).toEqual({ type: CONFIG_EVENT, detail: { objectCap: 40 } });
  });
});

describe("restart and reset", () => {
  it("restart dispatches the seed", async () => {
    const { events, user } = await setup();
    await fireEvent.input(screen.getByLabelText(/^seed$/), { target: { value: "1234" } });
    await user.click(screen.getByRole("button", { name: "restart" }));
    expect(events.at(-1)).toEqual({ type: RESTART_EVENT, detail: { seed: 1234 } });
  });

  it("reset to defaults restores every control and dispatches the defaults", async () => {
    const { events, user } = await setup();
    const speed = screen.getByLabelText(/pen speed/) as HTMLInputElement;
    await fireEvent.input(speed, { target: { value: "3" } });
    await user.click(screen.getByRole("button", { name: "reset to defaults" }));
    expect(events.at(-1)).toEqual({ type: CONFIG_EVENT, detail: { ...DEFAULT_SIM_CONFIG } });
    expect(Number((screen.getByLabelText(/pen speed/) as HTMLInputElement).value)).toBe(1);
  });
});

describe("unlimited", () => {
  it("sets objectCap to Infinity and disables the number field", async () => {
    const { events, user } = await setup();
    await user.click(screen.getByRole("checkbox", { name: /unlimited/ }));
    expect(events.at(-1)).toEqual({ type: CONFIG_EVENT, detail: { objectCap: Infinity } });
    expect((screen.getByLabelText(/object cap/) as HTMLInputElement).disabled).toBe(true);
    await user.click(screen.getByRole("checkbox", { name: /unlimited/ }));
    expect(events.at(-1)).toEqual({ type: CONFIG_EVENT, detail: { objectCap: null } });
  });
});

describe("frame budget", () => {
  it("warns only above FRAME_BUDGET_MS", async () => {
    await setup();
    const status = screen.getByRole("status");
    await fireEvent(
      window,
      new CustomEvent(STATS_EVENT, { detail: { objects: 30, stepMs: FRAME_BUDGET_MS - 2 } }),
    );
    expect(status.textContent).toContain("30 objects");
    expect(status.textContent).not.toContain("slow");
    await fireEvent(
      window,
      new CustomEvent(STATS_EVENT, { detail: { objects: 400, stepMs: FRAME_BUDGET_MS + 4 } }),
    );
    expect(status.textContent).toContain("slow");
  });
});

// Per-query matchMedia: `wide` answers min-width, `reduce` answers reduced motion.
function stubMedia({ wide = false, reduce = false } = {}) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width") ? wide : query.includes("reduce") ? reduce : false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
}
const gear = () => screen.getByRole("button", { name: "open playground controls" });
const obstacle = () => document.querySelector<HTMLElement>('[data-ink-obstacle="panel"]')!;

describe("gear box", () => {
  afterEach(() => {
    vi.useRealTimers();
    stubMedia();
  });

  it("renders only the gear button when collapsed, with no transform on the obstacle", () => {
    render(InkPanel);
    expect(gear().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.queryByLabelText(/^seed$/)).toBeNull();
    expect(obstacle().contains(gear())).toBe(true);
    expect(obstacle().style.transform).toBe("");
    expect(obstacle().querySelector("[data-living]")).not.toBeNull();
  });

  it("opens on click with focus on close, and Escape closes back to the gear", async () => {
    const user = userEvent.setup();
    render(InkPanel);
    expect(document.activeElement).toBe(document.body);
    await user.click(gear());
    const close = screen.getByRole("button", { name: "close playground controls" });
    expect(close.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(close);
    expect(screen.getAllByRole("slider").length).toBe(RANGE_CONTROLS.length);
    expect(obstacle().style.transform).toBe("");
    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(gear());
    await user.click(gear());
    await user.click(screen.getByRole("button", { name: "close playground controls" }));
    expect(document.activeElement).toBe(gear());
  });

  it("removes the spin timer and the pointer listener on unmount", () => {
    vi.useFakeTimers();
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(InkPanel);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(remove.mock.calls.some(([type]) => type === "pointermove")).toBe(true);
    remove.mockRestore();
  });

  it("removes the pointer listener when the panel opens", async () => {
    const remove = vi.spyOn(window, "removeEventListener");
    render(InkPanel);
    await fireEvent.click(gear());
    expect(remove.mock.calls.some(([type]) => type === "pointermove")).toBe(true);
    remove.mockRestore();
  });

  // The spin loop reschedules itself, so after 20 s of fake time a live loop still has a
  // timer. jsdom's own one-shot timers (it adds one on open) drain in that time.
  const drained = () => {
    vi.advanceTimersByTime(20_000);
    return vi.getTimerCount();
  };

  it("stops the spin timer while open and while the tab is hidden", async () => {
    vi.useFakeTimers();
    render(InkPanel);
    await fireEvent.click(gear());
    expect(drained()).toBe(0);
    await fireEvent.click(screen.getByRole("button", { name: "close playground controls" }));
    expect(drained()).toBeGreaterThan(0);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    await fireEvent(document, new Event("visibilitychange"));
    expect(drained()).toBe(0);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    await fireEvent(document, new Event("visibilitychange"));
  });
});

describe("phone layout", () => {
  afterEach(() => stubMedia());

  it("closes every group and puts the quick buttons on top below 768 px", async () => {
    stubMedia({ wide: false });
    render(InkPanel);
    await fireEvent.click(gear());
    const groups = document.querySelectorAll("details");
    expect(groups.length).toBe(CONTROL_GROUPS.length + 1);
    for (const group of groups) expect(group.open).toBe(false);
    // Closed groups keep their content in the DOM.
    expect(screen.getAllByRole("slider", { hidden: true }).length).toBe(RANGE_CONTROLS.length);
    const quick = document.querySelector("[data-quick-row]")!;
    for (const name of ["Add a predator", "Add a prey", "Reset ink ambient simulation", "restart"])
      expect(within(quick as HTMLElement).getByRole("button", { name })).toBeTruthy();
  });

  it("opens every group from 768 px, with no quick row", async () => {
    stubMedia({ wide: true });
    render(InkPanel);
    await fireEvent.click(gear());
    for (const group of document.querySelectorAll("details")) expect(group.open).toBe(true);
    expect(document.querySelector("[data-quick-row]")).toBeNull();
    expect(screen.getAllByRole("button", { name: "restart" }).length).toBe(1);
  });
});

describe("reduced motion", () => {
  afterEach(() => {
    vi.useRealTimers();
    stubMedia();
  });

  it("is static: no data-living and no spin timer", () => {
    stubMedia({ reduce: true });
    vi.useFakeTimers();
    render(InkPanel);
    expect(obstacle().querySelector("[data-living]")).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
