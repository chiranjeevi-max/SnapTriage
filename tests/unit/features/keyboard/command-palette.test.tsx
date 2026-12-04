/**
 * @module tests/unit/features/keyboard/command-palette
 *
 * The palette handles Mod+K separately because the shortcut registry ignores
 * modified keys, preserving browser actions such as Cmd+C.
 */
/* @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "@/features/keyboard";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/features/repos/components/app-shell";
import { useKeyboardStore } from "@/features/keyboard/keyboard-store";
import {
  matchShortcut,
  resetShortcutOverrides,
  setShortcutOverride,
} from "@/features/keyboard/shortcut-registry";

const { pathname } = vi.hoisted(() => ({ pathname: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: pathname }));
vi.mock("@/features/auth/components/user-menu", () => ({ UserMenu: () => null }));
vi.mock("@/features/repos/use-connected-repos", () => ({
  useConnectedRepos: () => ({ data: [] }),
}));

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
    resetShortcutOverrides();
  });

  it("opens on Mod+K while focus is in a text field", async () => {
    render(
      <>
        <input aria-label="draft" />
        <CommandPalette onCommand={vi.fn()} />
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
    render(<CommandPalette onCommand={vi.fn()} />);
    act(() => {
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    });
    expect(useKeyboardStore.getState().paletteOpen).toBe(true);
  });

  it("toggles closed on a second Mod+K", () => {
    render(<CommandPalette onCommand={vi.fn()} />);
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
    render(<CommandPalette onCommand={vi.fn()} />);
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

  it("dispatches the selected ID when two commands share a key", async () => {
    const onCommand = vi.fn();
    setShortcutOverride("toggle-state", "s");
    expect(matchShortcut(new KeyboardEvent("keydown", { key: "s" }))?.id).toBe("toggle-state");
    render(<CommandPalette onCommand={onCommand} />);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    fireEvent.click(await screen.findByRole("option", { name: /Snooze issue/ }));

    await waitFor(() => expect(onCommand).toHaveBeenCalledExactlyOnceWith("snooze"));
  });

  it("keeps Mod+K unavailable while the shortcut reference is open", () => {
    useKeyboardStore.setState({ overlayOpen: true });
    render(<CommandPalette onCommand={vi.fn()} />);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    expect(useKeyboardStore.getState().paletteOpen).toBe(false);
  });

  it("offers the shell trigger only on the inbox route", () => {
    const shell = () => (
      <TooltipProvider>
        <AppShell>Page</AppShell>
      </TooltipProvider>
    );
    pathname.mockReturnValue("/repos");
    const { rerender } = render(shell());
    expect(screen.queryByRole("button", { name: "Command palette" })).toBeNull();

    pathname.mockReturnValue("/settings");
    rerender(shell());
    expect(screen.queryByRole("button", { name: "Command palette" })).toBeNull();

    pathname.mockReturnValue("/inbox");
    rerender(shell());
    expect(screen.getByRole("button", { name: "Command palette" })).toBeDefined();
  });

  it("restores focus to each opener, including a button after a keyboard open", async () => {
    render(
      <>
        <input aria-label="Search issues" />
        <button onClick={() => useKeyboardStore.getState().setPaletteOpen(true)}>Commands</button>
        <CommandPalette onCommand={vi.fn()} />
      </>
    );
    const field = screen.getByLabelText("Search issues");
    field.focus();
    fireEvent.keyDown(field, { key: "k", ctrlKey: true });
    fireEvent.keyDown(await screen.findByLabelText("Search commands"), { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(field));

    const button = screen.getByRole("button", { name: "Commands" });
    button.focus();
    fireEvent.click(button);
    fireEvent.keyDown(await screen.findByLabelText("Search commands"), { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(button));
  });
});
