// Shared state of the pen and pencil buttons (#42): how many hand-added objects of each
// role are alive, and whether the manual cap is reached. The ink island writes it and the
// nav reads it. It lives in this module, so it survives ClientRouter page swaps, and it
// imports no simulation code, so the nav bundle stays small.
import { MANUAL_SPAWN_CAP } from "./config";

export interface RoleSpawnState {
  count: number;
  full: boolean;
}

export interface SpawnState {
  predator: RoleSpawnState;
  prey: RoleSpawnState;
}

type Listener = (state: SpawnState) => void;

const EMPTY: SpawnState = { predator: { count: 0, full: false }, prey: { count: 0, full: false } };
let current: SpawnState = EMPTY;
const listeners = new Set<Listener>();

const same = (a: SpawnState, b: SpawnState) =>
  a.predator.count === b.predator.count &&
  a.predator.full === b.predator.full &&
  a.prey.count === b.prey.count &&
  a.prey.full === b.prey.full;

export function getSpawnState(): SpawnState {
  return current;
}

/** Stores the new state and notifies the subscribers when it changed. */
export function setSpawnState(next: SpawnState): void {
  if (same(current, next)) return;
  current = next;
  for (const listener of listeners) listener(current);
}

/** Calls `listener` with the current state now and on every change. Returns the unsubscribe. */
export function subscribeSpawnState(listener: Listener): () => void {
  listeners.add(listener);
  listener(current);
  return () => listeners.delete(listener);
}

// Click queue. The ink island starts after the page content (client:afterload), so a
// pen, pencil or reset click can come before it listens. Requests wait here until the
// island attaches a consumer, then drain in order.

export type SpawnRole = "predator" | "prey";
export interface SpawnConsumer {
  spawn(role: SpawnRole): void;
  reset(): void;
}
type Request = { kind: SpawnRole | "reset"; at: number };

/** A queued request older than this is dropped when the queue drains. */
export const QUEUE_EXPIRY_MS = 3000;

let queue: Request[] = [];
let consumer: SpawnConsumer | null = null;

function enqueue(kind: Request["kind"]): void {
  const at = performance.now();
  if (kind === "reset") {
    // A reset clears the spawns before it, and several resets are one.
    queue = [{ kind, at }];
    return;
  }
  if (queue.filter((r) => r.kind === kind).length >= MANUAL_SPAWN_CAP) return;
  queue.push({ kind, at });
}

/** Asks the island for a hand-added pen (predator) or pencil (prey). */
export function requestSpawn(role: SpawnRole): void {
  if (consumer) consumer.spawn(role);
  else enqueue(role);
}

/** Asks the island to reset the simulation. */
export function requestReset(): void {
  if (consumer) consumer.reset();
  else enqueue("reset");
}

/** The island takes requests from now on: queued ones first, in order. Returns the detach. */
export function attachSpawnConsumer(next: SpawnConsumer): () => void {
  consumer = next;
  const now = performance.now();
  const pending = queue;
  queue = [];
  for (const { kind, at } of pending) {
    if (now - at > QUEUE_EXPIRY_MS) continue;
    if (kind === "reset") next.reset();
    else next.spawn(kind);
  }
  return () => {
    if (consumer === next) consumer = null;
  };
}

/** Back to the empty state with no subscribers, no queue and no consumer; for tests. */
export function resetSpawnState(): void {
  current = EMPTY;
  listeners.clear();
  queue = [];
  consumer = null;
}
