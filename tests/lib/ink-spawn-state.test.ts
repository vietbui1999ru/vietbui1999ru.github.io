import { afterEach, describe, expect, it, vi } from "vitest";
import {
  QUEUE_EXPIRY_MS,
  attachSpawnConsumer,
  getSpawnState,
  requestReset,
  requestSpawn,
  resetSpawnState,
  setSpawnState,
  subscribeSpawnState,
} from "@/lib/ink-ambient/spawn-state";
import { addPredator, createWorld, setGeometry, spawnStateOf } from "@/lib/ink-ambient/world";
import { getRouteProfile } from "@/lib/ink-ambient/config";

const full = { predator: { count: 6, full: true }, prey: { count: 2, full: false } };

afterEach(() => resetSpawnState());

describe("spawn state store", () => {
  it("starts empty and not full", () => {
    expect(getSpawnState()).toEqual({
      predator: { count: 0, full: false },
      prey: { count: 0, full: false },
    });
  });

  it("gives a subscriber the current value at once and every later change", () => {
    const seen = vi.fn();
    setSpawnState(full);
    const stop = subscribeSpawnState(seen);
    expect(seen).toHaveBeenLastCalledWith(full);
    const next = { ...full, prey: { count: 3, full: false } };
    setSpawnState(next);
    expect(seen).toHaveBeenLastCalledWith(next);
    expect(seen).toHaveBeenCalledTimes(2);
    stop();
    setSpawnState(full);
    expect(seen).toHaveBeenCalledTimes(2);
  });

  it("does not notify when the value is unchanged", () => {
    const seen = vi.fn();
    setSpawnState(full);
    subscribeSpawnState(seen);
    setSpawnState({ predator: { count: 6, full: true }, prey: { count: 2, full: false } });
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("spawnStateOf reports the hand-added counts and the cap for a world", () => {
    const world = createWorld({ pointerFine: true }, 3);
    setGeometry(world, { width: 1280, height: 800, obstacles: [], profile: getRouteProfile("/") });
    world.objects.length = 0;
    for (let i = 0; i < 8; i += 1) addPredator(world, 0);
    expect(spawnStateOf(world)).toEqual({
      predator: { count: 6, full: true },
      prey: { count: 0, full: false },
    });
  });
});

describe("queue", () => {
  // Records what a consumer receives, in order.
  function recorder() {
    const calls: string[] = [];
    return {
      calls,
      consumer: { spawn: (role: string) => calls.push(role), reset: () => calls.push("reset") },
    };
  }
  afterEach(() => vi.useRealTimers());

  it("holds requests until a consumer attaches, then drains them in order", () => {
    requestSpawn("predator");
    requestSpawn("prey");
    requestSpawn("predator");
    const { calls, consumer } = recorder();
    attachSpawnConsumer(consumer);
    expect(calls).toEqual(["predator", "prey", "predator"]);
  });

  it("keeps at most 6 queued spawns per role", () => {
    for (let i = 0; i < 9; i++) requestSpawn("prey");
    requestSpawn("predator");
    const { calls, consumer } = recorder();
    attachSpawnConsumer(consumer);
    expect(calls.filter((c) => c === "prey")).toHaveLength(6);
    expect(calls.filter((c) => c === "predator")).toHaveLength(1);
  });

  it("a reset clears the spawns before it, and several resets are one", () => {
    requestSpawn("predator");
    requestReset();
    requestReset();
    requestSpawn("prey");
    const { calls, consumer } = recorder();
    attachSpawnConsumer(consumer);
    expect(calls).toEqual(["reset", "prey"]);
  });

  it("drops requests older than 3000 ms", () => {
    vi.useFakeTimers();
    requestSpawn("predator");
    vi.advanceTimersByTime(QUEUE_EXPIRY_MS + 1);
    requestSpawn("prey");
    const { calls, consumer } = recorder();
    attachSpawnConsumer(consumer);
    expect(calls).toEqual(["prey"]);
  });

  it("forwards at once while attached, and queues again after detach", () => {
    const { calls, consumer } = recorder();
    const detach = attachSpawnConsumer(consumer);
    requestSpawn("prey");
    requestReset();
    expect(calls).toEqual(["prey", "reset"]);
    detach();
    requestSpawn("predator");
    expect(calls).toEqual(["prey", "reset"]);
    const next = recorder();
    attachSpawnConsumer(next.consumer);
    expect(next.calls).toEqual(["predator"]);
  });
});
