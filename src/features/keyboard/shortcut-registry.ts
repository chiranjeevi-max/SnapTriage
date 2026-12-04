/**
 * @module keyboard/shortcut-registry
 *
 * Central registry of all keyboard shortcuts in SnapTriage.
 *
 * Each shortcut has an `id` (used to dispatch actions), a `key` (the physical key),
 * an optional `shift` modifier, a human-readable `description`, and a `category`
 * for grouping in the shortcut overlay.
 *
 * {@link matchShortcut} performs the key→shortcut lookup on each keydown event.
 */

/** Definition of a single keyboard shortcut. */
export interface Shortcut {
  id: string;
  key: string;
  shift?: boolean;
  description: string;
  category: "navigation" | "triage" | "utility";
}

const OVERRIDE_STORAGE_KEY = "snaptriage:shortcut-overrides";
const EMPTY_OVERRIDES: Record<string, string> = {};

let overrideRaw: string | null = null;
let overrideSnapshot: Record<string, string> = EMPTY_OVERRIDES;
let overrideDirty = true;
/**
 * Overrides this tab holds that storage refused to keep.
 *
 * A blocked or full storage must not make a rebind silently revert; the value
 * still applies for this session. A later successful write or reset clears
 * this map and storage becomes authoritative again.
 */
let unsavedOverrides: Record<string, string> | null = null;
const overrideListeners = new Set<() => void>();

function parseOverrides(raw: string | null): Record<string, string> {
  if (!raw) return EMPTY_OVERRIDES;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return EMPTY_OVERRIDES;
    }
    const overrides: Record<string, string> = {};
    for (const [id, key] of Object.entries(parsed)) {
      if (typeof key === "string" && key.length > 0) overrides[id] = key;
    }
    return overrides;
  } catch {
    return EMPTY_OVERRIDES;
  }
}

/**
 * The current override map, stable between localStorage changes.
 *
 * `useSyncExternalStore` needs a cached snapshot; this returns the same object
 * until the raw value changes. On the server it returns the empty map, so the
 * first client render matches the server markup and the real overrides arrive
 * after hydration. Storage can be blocked by the browser; that is treated as
 * no overrides, matching the pre-store read.
 */
export function getShortcutOverridesSnapshot(): Record<string, string> {
  if (typeof window === "undefined") return EMPTY_OVERRIDES;
  // A value this tab wrote but storage refused takes precedence over whatever
  // stale value is still on disk.
  if (unsavedOverrides) return unsavedOverrides;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(OVERRIDE_STORAGE_KEY);
  } catch {
    return EMPTY_OVERRIDES;
  }
  if (overrideDirty || raw !== overrideRaw) {
    overrideRaw = raw;
    overrideSnapshot = parseOverrides(raw);
    overrideDirty = false;
  }
  return overrideSnapshot;
}

/** The server snapshot: no storage exists, so no overrides. */
export function getServerShortcutOverridesSnapshot(): Record<string, string> {
  return EMPTY_OVERRIDES;
}

function handleStorageChange(event: StorageEvent): void {
  if (event.key === OVERRIDE_STORAGE_KEY || event.key === null) {
    notifyShortcutOverridesChanged();
  }
}

/** Subscribes to same-tab and cross-tab override changes. */
export function subscribeToShortcutOverrides(listener: () => void): () => void {
  overrideListeners.add(listener);
  if (typeof window !== "undefined" && overrideListeners.size === 1) {
    window.addEventListener("storage", handleStorageChange);
  }
  return () => {
    overrideListeners.delete(listener);
    if (typeof window !== "undefined" && overrideListeners.size === 0) {
      window.removeEventListener("storage", handleStorageChange);
    }
  };
}

function notifyShortcutOverridesChanged(): void {
  overrideDirty = true;
  for (const listener of overrideListeners) listener();
}

function readOverrides(): Record<string, string> {
  return getShortcutOverridesSnapshot();
}

/** Returns the effective key for a shortcut, including any user override. */
export function getShortcutKey(shortcut: Shortcut): string {
  const override = readOverrides()[shortcut.id];
  return typeof override === "string" && override.length > 0 ? override : shortcut.key;
}

/** Persists an override for a shortcut key. */
export function setShortcutOverride(id: string, key: string): void {
  if (typeof window === "undefined") return;
  const overrides = { ...readOverrides(), [id]: key };
  try {
    window.localStorage.setItem(OVERRIDE_STORAGE_KEY, JSON.stringify(overrides));
    unsavedOverrides = null;
  } catch {
    // A write that cannot persist still applies for this session, so the
    // keycap does not silently revert under the user.
    unsavedOverrides = overrides;
  }
  notifyShortcutOverridesChanged();
}

/** Removes all user keyboard shortcut overrides. */
export function resetShortcutOverrides(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(OVERRIDE_STORAGE_KEY);
    unsavedOverrides = null;
  } catch {
    // The reset still takes effect for this session even if storage refuses it.
    unsavedOverrides = EMPTY_OVERRIDES;
  }
  notifyShortcutOverridesChanged();
}

/** Complete list of registered shortcuts, ordered by category then key. */
export const shortcuts: Shortcut[] = [
  { id: "move-down", key: "j", category: "navigation", description: "Next issue" },
  { id: "move-up", key: "k", category: "navigation", description: "Previous issue" },
  { id: "open-detail", key: "Enter", category: "navigation", description: "Open issue" },
  { id: "close-detail", key: "Escape", category: "navigation", description: "Close detail" },
  { id: "priority-0", key: "1", category: "triage", description: "Set P0 Critical" },
  { id: "priority-1", key: "2", category: "triage", description: "Set P1 High" },
  { id: "priority-2", key: "3", category: "triage", description: "Set P2 Medium" },
  { id: "priority-3", key: "4", category: "triage", description: "Set P3 Low" },
  { id: "dismiss", key: "d", category: "triage", description: "Toggle dismiss" },
  { id: "toggle-state", key: "c", category: "triage", description: "Close or reopen issue" },
  { id: "labels", key: "l", category: "triage", description: "Edit labels" },
  { id: "assignees", key: "a", category: "triage", description: "Edit assignees" },
  { id: "snooze", key: "s", category: "triage", description: "Snooze issue" },
  { id: "presets", key: "t", category: "triage", description: "Use a saved decision" },
  {
    id: "follow-up",
    key: "w",
    category: "triage",
    description: "Wait for a reply",
  },
  { id: "undo", key: "z", category: "triage", description: "Undo last action" },
  { id: "select-toggle", key: "x", category: "triage", description: "Select issue" },
  {
    id: "select-all",
    key: "X",
    shift: true,
    category: "triage",
    description: "Select all visible",
  },
  {
    id: "batch-push",
    key: "P",
    shift: true,
    category: "triage",
    description: "Write held changes",
  },
  { id: "refresh", key: "r", category: "utility", description: "Check for new issues" },
  {
    id: "toggle-overlay",
    key: "?",
    shift: true,
    category: "utility",
    description: "Show shortcuts",
  },
];

/** Human-readable labels for shortcut categories. */
export const categoryLabels: Record<Shortcut["category"], string> = {
  navigation: "Navigation",
  triage: "Triage",
  utility: "Utility",
};

/** Display order for shortcut categories. */
export const categoryOrder: Shortcut["category"][] = ["navigation", "triage", "utility"];

/**
 * Formats a shortcut's effective key for display.
 *
 * @param shortcut - The shortcut definition.
 * @param key - The effective key, after any override.
 */
export function formatKeyValue(shortcut: Shortcut, key: string): string {
  if (key === "Enter") return "↵";
  if (key === "Escape") return "Esc";
  if (shortcut.shift) {
    return key === "?" ? "?" : `Shift+${key.toUpperCase()}`;
  }
  return key.toUpperCase();
}

/**
 * Formats a shortcut key for display (e.g., Enter → "↵", Escape → "Esc").
 * @param shortcut - The shortcut definition.
 */
export function formatKey(shortcut: Shortcut): string {
  return formatKeyValue(shortcut, getShortcutKey(shortcut));
}

/**
 * Matches a keyboard event to a registered shortcut.
 * Compares keys case-insensitively and checks the shift modifier.
 * @param event - The browser KeyboardEvent to match.
 * @returns The matched shortcut, or `null` if no match.
 */
export function matchShortcut(event: KeyboardEvent): Shortcut | null {
  // A modified keystroke belongs to the browser or the OS, never to a bare
  // shortcut. Without this, Cmd+C on selected issue text matched `c` and closed
  // the issue instead of copying.
  if (event.ctrlKey || event.metaKey || event.altKey) return null;

  for (const shortcut of shortcuts) {
    if (shortcut.shift && !event.shiftKey) continue;
    if (!shortcut.shift && event.shiftKey) continue;

    const eventKey = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const resolvedKey = getShortcutKey(shortcut);
    const shortcutKey = resolvedKey.length === 1 ? resolvedKey.toLowerCase() : resolvedKey;

    if (eventKey === shortcutKey) return shortcut;
  }
  return null;
}
