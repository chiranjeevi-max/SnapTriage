/**
 * @module keyboard/components/shortcut-overlay
 *
 * Modal dialog listing all registered keyboard shortcuts, grouped by category.
 * Toggled by pressing "?" or clicking the keyboard icon in the sidebar.
 *
 * Four rules shape the layout:
 * - The dialog is capped below the viewport so it never touches the screen edge.
 * - The header is sticky, so scrolling the reference keeps its title and the
 *   sentence that explains rebinding.
 * - The footer is sticky, so Reset stays reachable without scrolling.
 * - The body fades at the bottom while more content remains, so the
 *   continuation is visible before the user tries to scroll.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useKeyboardStore } from "@/features/keyboard/keyboard-store";
import {
  shortcuts,
  setShortcutOverride,
  resetShortcutOverrides,
  categoryLabels,
  categoryOrder,
} from "@/features/keyboard/shortcut-registry";
import { ShortcutKbd } from "@/features/keyboard/components/shortcut-kbd";

/** Modal dialog showing all keyboard shortcuts grouped by category. */
export function ShortcutOverlay() {
  const { overlayOpen, toggleOverlay } = useKeyboardStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!editingId) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setEditingId(null);
        return;
      }
      setShortcutOverride(editingId, event.key);
      setEditingId(null);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [editingId]);

  // The fade is a measurement, not a guess: it appears only while the body can
  // still scroll, and disappears at the end.
  useEffect(() => {
    const element = bodyRef.current;
    if (!overlayOpen || !element) return;
    const update = () => {
      setHasMoreBelow(element.scrollHeight - element.scrollTop - element.clientHeight > 4);
    };
    update();
    element.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      element.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [overlayOpen]);

  const grouped = categoryOrder.map((cat) => ({
    label: categoryLabels[cat],
    shortcuts: shortcuts.filter((s) => s.category === cat),
  }));

  return (
    <Dialog open={overlayOpen} onOpenChange={toggleOverlay}>
      <DialogContent className="flex max-h-[calc(100dvh-3rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12">
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Navigate and triage without leaving the keyboard. Select a key to rebind it.
          </DialogDescription>
        </DialogHeader>

        <div className="relative min-h-0 flex-1">
          <div ref={bodyRef} className="h-full space-y-5 overflow-y-auto px-5 pb-8 pt-4">
            {grouped.map((group) => (
              <div key={group.label}>
                <h3 className="mb-2 text-xs font-medium text-muted-foreground">{group.label}</h3>
                <div className="space-y-0.5">
                  {group.shortcuts.map((shortcut) => (
                    <div
                      key={shortcut.id}
                      className="flex min-w-0 items-center justify-between gap-3 rounded-md px-1 text-sm"
                    >
                      <span className="min-w-0 break-words text-muted-foreground">
                        {shortcut.description}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingId(shortcut.id)}
                        className="inline-flex min-h-8 min-w-11 shrink-0 items-center justify-center rounded-md px-2 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                        aria-label={`Rebind ${shortcut.description}`}
                      >
                        {editingId === shortcut.id ? (
                          <span className="rounded border border-dashed border-border px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                            Press a key…
                          </span>
                        ) : (
                          <ShortcutKbd id={shortcut.id} />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {hasMoreBelow && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-popover to-transparent"
            />
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t px-5 py-3">
          <span className="text-[11px] text-muted-foreground">{shortcuts.length} shortcuts</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={resetShortcutOverrides}
            className="h-8 px-2 text-xs text-muted-foreground"
          >
            Reset to defaults
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
