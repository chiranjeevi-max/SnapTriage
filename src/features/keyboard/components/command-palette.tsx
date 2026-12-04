/**
 * @module keyboard/components/command-palette
 *
 * The index of everything the app can do, at one keystroke.
 *
 * A keyboard-first product that documents 20 bindings in an overlay has still
 * made the user memorise them. The palette is the discovery surface: type what
 * you want to do, see the command and its accelerator, run it.
 *
 * Why the listener is here and not in the shortcut registry: `matchShortcut`
 * returns `null` for any event carrying `ctrlKey`, `metaKey`, or `altKey`, on
 * purpose, so that `Cmd+C` copies rather than closing the selected issue. A
 * `Mod+K` binding added to that registry would therefore never fire. This
 * listener runs on the capture phase, before the registry sees the event.
 *
 * The commands themselves come from the registry, so the palette cannot fall
 * behind it.
 *
 * Focus is restored to whatever was focused before the palette opened, so a
 * keyboard user running a command from row 300 returns to row 300.
 */
"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useKeyboardStore } from "@/features/keyboard/keyboard-store";
import { shortcuts, formatKey, getShortcutKey } from "@/features/keyboard/shortcut-registry";
import type { Shortcut } from "@/features/keyboard/shortcut-registry";

/**
 * The commands the palette offers.
 *
 * Derived from the registry rather than listed again, so a new binding appears
 * in the palette the moment it is registered and the two cannot drift.
 */
const CATEGORY_LABELS: Record<Shortcut["category"], string> = {
  navigation: "Navigate",
  triage: "Triage",
  utility: "Workspace",
};

/**
 * Runs a registry shortcut through the same dispatcher a keypress would use.
 *
 * The palette must not reimplement triage. It synthesises the event the
 * dispatcher already understands, so a command and its key cannot drift.
 *
 * @param id - The registry id to run.
 */
function runShortcut(id: string): void {
  const shortcut = shortcuts.find((entry) => entry.id === id);
  if (!shortcut) return;
  const key = getShortcutKey(shortcut);
  const event = new KeyboardEvent("keydown", {
    key,
    shiftKey: shortcut.shift ?? false,
    bubbles: true,
    cancelable: true,
  });
  window.dispatchEvent(event);
}

/**
 * The command palette.
 *
 * @returns The dialog, mounted once per app shell.
 */
export function CommandPalette() {
  const paletteOpen = useKeyboardStore((state) => state.paletteOpen);
  const setPaletteOpen = useKeyboardStore((state) => state.setPaletteOpen);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const close = useCallback(() => {
    setPaletteOpen(false);
    // Restoring focus is the difference between a palette and a trap: without
    // it a keyboard user is dropped at the top of the document.
    const target = returnFocusRef.current;
    if (target && document.contains(target)) {
      requestAnimationFrame(() => target.focus());
    }
  }, [setPaletteOpen]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const isPaletteChord = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      if (!isPaletteChord) return;
      event.preventDefault();
      event.stopPropagation();
      const state = useKeyboardStore.getState();
      if (state.paletteOpen) {
        useKeyboardStore.getState().setPaletteOpen(false);
        return;
      }
      returnFocusRef.current = document.activeElement as HTMLElement | null;
      state.setPaletteOpen(true);
    }

    // Capture phase: this must win over the registry's modifier guard.
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, []);

  const commands = shortcuts;

  const groups = (["navigation", "triage", "utility"] as const).map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    items: commands.filter((command) => command.category === category),
  }));

  return (
    <CommandDialog
      open={paletteOpen}
      onOpenChange={(open) => (open ? setPaletteOpen(true) : close())}
      title="Command palette"
      description="Search for a command to run"
      showCloseButton={false}
      className="sm:max-w-lg"
    >
      <CommandInput placeholder="Type a command or a key…" aria-label="Search commands" />
      <CommandList className="max-h-[min(24rem,60dvh)]">
        <CommandEmpty>No matching command.</CommandEmpty>
        {groups.map((group) => (
          <div key={group.category}>
            <CommandGroup heading={group.label}>
              {group.items.map((command) => (
                <CommandItem
                  key={command.id}
                  value={`${command.description} ${command.id} ${formatKey(command)}`}
                  onSelect={() => {
                    close();
                    // The dispatch has to happen after the dialog releases
                    // focus, or the synthetic key lands inside the palette.
                    requestAnimationFrame(() => runShortcut(command.id));
                  }}
                >
                  <span className="flex-1 truncate">{command.description}</span>
                  <kbd className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-muted px-1.5 font-mono text-[11px] text-muted-foreground">
                    {formatKey(command)}
                  </kbd>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
          </div>
        ))}
      </CommandList>
    </CommandDialog>
  );
}
