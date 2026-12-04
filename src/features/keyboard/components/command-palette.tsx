/**
 * @module keyboard/components/command-palette
 *
 * Inbox command picker. Its capture listener handles Mod+K before the
 * ordinary shortcut matcher, which ignores modified keys.
 */
"use client";

import { useEffect, useRef } from "react";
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
import { shortcuts, formatKey } from "@/features/keyboard/shortcut-registry";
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

/** Runs the selected command through the inbox dispatcher by ID. */
export function CommandPalette({ onCommand }: { onCommand: (id: string) => void }) {
  const paletteOpen = useKeyboardStore((state) => state.paletteOpen);
  const setPaletteOpen = useKeyboardStore((state) => state.setPaletteOpen);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(
    () =>
      useKeyboardStore.subscribe((state, previous) => {
        if (state.paletteOpen === previous.paletteOpen) return;
        if (state.paletteOpen) {
          const active = document.activeElement;
          returnFocusRef.current = active instanceof HTMLElement ? active : null;
          return;
        }

        const target = returnFocusRef.current;
        returnFocusRef.current = null;
        requestAnimationFrame(() => {
          if (!useKeyboardStore.getState().paletteOpen && target?.isConnected) target.focus();
        });
      }),
    []
  );

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const isPaletteChord = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      if (!isPaletteChord) return;
      const state = useKeyboardStore.getState();
      if (state.overlayOpen || state.isAnyPickerOpen()) return;
      event.preventDefault();
      event.stopPropagation();
      state.setPaletteOpen(!state.paletteOpen);
    }

    // Capture phase: this must win over the registry's modifier guard.
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      useKeyboardStore.getState().setPaletteOpen(false);
    };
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
      onOpenChange={setPaletteOpen}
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
                    setPaletteOpen(false);
                    requestAnimationFrame(() => onCommand(command.id));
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
