/**
 * @module inbox/use-density
 *
 * The queue's row density, persisted per browser.
 *
 * Density is presentation state, not server state: it belongs to this device
 * and this reader, so it lives in `localStorage` beside the shortcut overrides
 * rather than in the database. It is read through `useSyncExternalStore` so the
 * first client render matches the server markup and the real value arrives
 * after hydration.
 */
"use client";

import { useSyncExternalStore } from "react";

/** How tall a queue row is and how much it shows. */
export type Density = "comfortable" | "compact" | "dense";

/** Every density, in the order the control offers them. */
export const DENSITIES: Array<{ value: Density; label: string }> = [
  { value: "comfortable", label: "Comfortable" },
  { value: "compact", label: "Compact" },
  { value: "dense", label: "Dense" },
];

const STORAGE_KEY = "snaptriage:density";
const DEFAULT_DENSITY: Density = "compact";

let raw: string | null = null;
let snapshot: Density = DEFAULT_DENSITY;
let dirty = true;
const listeners = new Set<() => void>();

function isDensity(value: string | null): value is Density {
  return value === "comfortable" || value === "compact" || value === "dense";
}

/**
 * A storage read that cannot throw.
 *
 * A blocked or full storage must not break the queue, so a read failure reads
 * as the default rather than propagating.
 */
function read(): Density {
  if (typeof window === "undefined") return DEFAULT_DENSITY;
  let stored: string | null;
  try {
    stored = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return DEFAULT_DENSITY;
  }
  if (dirty || stored !== raw) {
    raw = stored;
    snapshot = isDensity(stored) ? stored : DEFAULT_DENSITY;
    dirty = false;
  }
  return snapshot;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== "undefined" && listeners.size === 1) {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined" && listeners.size === 0) {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

function handleStorage(event: StorageEvent): void {
  if (event.key === STORAGE_KEY || event.key === null) {
    dirty = true;
    for (const listener of listeners) listener();
  }
}

/** Writes the density and tells every subscriber. */
export function writeDensity(next: Density): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // The choice still applies for this session; the next render reads it back.
    raw = next;
  }
  snapshot = next;
  dirty = true;
  for (const listener of listeners) listener();
}

/** The server snapshot: no storage exists, so the default. */
function serverSnapshot(): Density {
  return DEFAULT_DENSITY;
}

/** Subscribes to the active density. */
export function useDensity(): Density {
  return useSyncExternalStore(subscribe, read, serverSnapshot);
}
