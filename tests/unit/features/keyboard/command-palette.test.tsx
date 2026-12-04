/**
 * @module tests/unit/features/keyboard/command-palette
 *
 * The palette's one structural contract: `Mod+K` must open it even though the
 * shortcut registry deliberately rejects every modified keystroke.
 *
 * `matchShortcut` returns `null` for `ctrlKey`, `metaKey`, and `altKey` so that
 * Cmd+C copies instead of closing the selected issue. The palette therefore
 * cannot live in that registry, and this test pins the separate capture-phase
 * listener that makes it work, including while focus is in a text field.
 */
/* @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "@/features/keyboard";
import { useKeyboardStore } from "@/features/keyboard/keyboard-store";
import { matchShortcut } from "@/features/keyboard/shortcut-registry";

/** cmdk measures its list with a ResizeObserver jsdom does not implement. */
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe("command palette", () => {
  beforeEach(() => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    Element.prototype.scrollIntoView = vi.fn();
    useKeyboardStore.getState().reset();
  });

  it("opens on Mod+K while focus is in a text field", async () => {
    render(
      <>
        <input aria-label="draft" />
        <CommandPalette />
      </>
    );
    const field = screen.getByLabelText("draft");
    field.focus();
    expect(document.activeElement).toBe(field);

    act(() => {
      fireEvent.keyDown(field, { key: "k", metaKey: true });
    });

    expect(useKeyboardStore.getState().paletteOpen).toBe(true);
  });

  it("also opens with Ctrl+K so it is not a macOS-only affordance", () => {
    render(<CommandPalette />);
    act(() => {
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    });
    expect(useKeyboardStore.getState().paletteOpen).toBe(true);
  });

  it("toggles closed on a second Mod+K", () => {
    render(<CommandPalette />);
    act(() => {
      fireEvent.keyDown(window, { key: "k", metaKey: true });
    });
    expect(useKeyboardStore.getState().paletteOpen).toBe(true);

    act(() => {
      fireEvent.keyDown(window, { key: "k", metaKey: true });
    });
    expect(useKeyboardStore.getState().paletteOpen).toBe(false);
  });

  it("proves the registry cannot be the mechanism: it rejects every modifier", () => {
    // This is the reason the palette owns its own listener. If the registry
    // ever stopped rejecting modifiers, the palette's capture listener could
    // be folded into it; until then, this assertion documents the constraint.
    const event = new KeyboardEvent("keydown", { key: "k", metaKey: true });
    expect(matchShortcut(event)).toBeNull();
  });

  it("lists commands with their accelerators and filters as you type", async () => {
    render(<CommandPalette />);
    act(() => {
      fireEvent.keyDown(window, { key: "k", metaKey: true });
    });

    await waitFor(() => {
      expect(screen.getByText("Next issue")).toBeDefined();
    });
    expect(screen.getByText("Toggle dismiss")).toBeDefined();
    // Every row carries its key, read from the registry rather than duplicated.
    expect(screen.getByText("J")).toBeDefined();
    expect(screen.getByText("D")).toBeDefined();

    const input = screen.getByLabelText("Search commands");
    act(() => {
      fireEvent.change(input, { target: { value: "snooze" } });
    });

    await waitFor(() => {
      expect(screen.getByText("Snooze issue")).toBeDefined();
    });
    expect(screen.queryByText("Next issue")).toBeNull();
  });
});
