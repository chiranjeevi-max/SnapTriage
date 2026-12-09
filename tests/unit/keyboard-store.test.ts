/* @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { useKeyboardStore } from "@/features/keyboard/keyboard-store";
import { useInboxWorkbench } from "@/features/inbox/use-inbox-workbench";
import { WORST_CASE_ISSUES } from "@/features/dev-tools/fixtures";

const rows = Array.from({ length: 4 }, (_, index) => ({
  ...WORST_CASE_ISSUES[0],
  id: "issue-" + index,
}));

function renderWorkbench(queue = rows) {
  return renderHook(({ queue, failed }) => useInboxWorkbench(queue, queue, failed, () => {}), {
    initialProps: { queue, failed: false },
  });
}

describe("keyboard-store", () => {
  beforeEach(() => {
    useKeyboardStore.getState().reset();
  });

  describe("initial state", () => {
    it("has correct default values", () => {
      const state = useKeyboardStore.getState();
      expect(state.queueCursor).toBeNull();
      expect(state.detailOpen).toBe(true);
      expect(state.overlayOpen).toBe(false);
      expect(state.triagePicker).toBeNull();
      expect(state.savedReplyPickerOpen).toBe(false);
      expect(state.followUpPanelOpen).toBe(false);
      expect(state.triageMenuOpen).toBe(false);
      expect(state.bulkConfirmOpen).toBe(false);
      expect(state.followUpArmRequested).toBeNull();
      expect(state.advanceFromIssueId).toBeNull();
    });
  });

  describe("queue cursor", () => {
    it("stores the selected issue and its fallback position", () => {
      useKeyboardStore.getState().setQueueCursor({ issueId: "issue-3", index: 3 });
      expect(useKeyboardStore.getState().queueCursor).toEqual({ issueId: "issue-3", index: 3 });
    });

    it("clamps the position when the queue shrinks", () => {
      const { result, rerender } = renderWorkbench();
      act(() => result.current.selectIssue(rows[3]));
      rerender({ queue: rows.slice(0, 2), failed: false });
      expect(result.current.selectedIndex).toBe(1);
      expect(result.current.queueIssue?.id).toBe(rows[1].id);
    });

    it("preserves the cursor through an unavailable queue", () => {
      const { result, rerender } = renderWorkbench();
      act(() => result.current.selectIssue(rows[2]));
      rerender({ queue: [], failed: true });
      act(() => result.current.moveSelection(1));
      expect(result.current.queueIssue).toBeNull();
      expect(useKeyboardStore.getState().queueCursor?.issueId).toBe(rows[2].id);
      rerender({ queue: rows, failed: false });
      expect(result.current.queueIssue?.id).toBe(rows[2].id);
    });

    it("has no selection or navigation target in an empty queue", () => {
      const { result } = renderWorkbench([]);
      act(() => result.current.moveSelection(1));
      expect(result.current.selectedIndex).toBe(-1);
      expect(result.current.queueIssue).toBeNull();
    });

    it("reopens the detail pane when the cursor moves", () => {
      const { result } = renderWorkbench();
      act(() => result.current.closeDetail());
      act(() => result.current.moveSelection(1));
      expect(result.current.queueIssue?.id).toBe(rows[1].id);
      expect(result.current.detailOpen).toBe(true);
    });

    it("advances after a write without reopening a closed pane", () => {
      const { result } = renderWorkbench();
      act(() => result.current.closeDetail());
      act(() => useKeyboardStore.getState().requestAdvance(rows[0].id));
      expect(result.current.queueIssue?.id).toBe(rows[1].id);
      expect(result.current.detailOpen).toBe(false);
    });

    it("does not reopen the pane when a filter repositions the cursor", () => {
      const { result, rerender } = renderWorkbench();
      act(() => result.current.closeDetail());
      rerender({ queue: rows.slice(1), failed: false });
      expect(result.current.queueIssue?.id).toBe(rows[1].id);
      expect(result.current.detailOpen).toBe(false);
    });

    it.each([
      [0, 1, 1],
      [2, -1, 1],
      [0, -1, 0],
      [3, 1, 3],
    ])("moves from %i by %i to %i", (start, delta, end) => {
      const { result } = renderWorkbench();
      act(() => result.current.selectIssue(rows[start]));
      act(() => result.current.moveSelection(delta));
      expect(result.current.queueIssue?.id).toBe(rows[end].id);
    });
  });

  describe("toggleOverlay", () => {
    it("toggles overlayOpen", () => {
      useKeyboardStore.getState().toggleOverlay();
      expect(useKeyboardStore.getState().overlayOpen).toBe(true);

      useKeyboardStore.getState().toggleOverlay();
      expect(useKeyboardStore.getState().overlayOpen).toBe(false);
    });
  });

  describe("pickers", () => {
    it.each(["labels", "assignees", "snooze", "presets"] as const)(
      "stores the displayed issue as the %s picker target",
      (kind) => {
        const state = useKeyboardStore.getState();
        const target = { kind, issueId: "issue-7" };
        state.setTriagePicker(target);
        expect(useKeyboardStore.getState().triagePicker).toEqual(target);
        state.setTriagePicker(null);
        expect(useKeyboardStore.getState().triagePicker).toBeNull();
      }
    );

    it("updates savedReplyPickerOpen", () => {
      useKeyboardStore.getState().setSavedReplyPickerOpen(true);
      expect(useKeyboardStore.getState().savedReplyPickerOpen).toBe(true);

      useKeyboardStore.getState().setSavedReplyPickerOpen(false);
      expect(useKeyboardStore.getState().savedReplyPickerOpen).toBe(false);
    });

    it("updates followUpPanelOpen", () => {
      useKeyboardStore.getState().setFollowUpPanelOpen(true);
      expect(useKeyboardStore.getState().followUpPanelOpen).toBe(true);

      useKeyboardStore.getState().setFollowUpPanelOpen(false);
      expect(useKeyboardStore.getState().followUpPanelOpen).toBe(false);
    });

    it("updates triageMenuOpen", () => {
      useKeyboardStore.getState().setTriageMenuOpen(true);
      expect(useKeyboardStore.getState().triageMenuOpen).toBe(true);

      useKeyboardStore.getState().setTriageMenuOpen(false);
      expect(useKeyboardStore.getState().triageMenuOpen).toBe(false);
    });

    it("updates bulkConfirmOpen", () => {
      useKeyboardStore.getState().setBulkConfirmOpen(true);
      expect(useKeyboardStore.getState().bulkConfirmOpen).toBe(true);

      useKeyboardStore.getState().setBulkConfirmOpen(false);
      expect(useKeyboardStore.getState().bulkConfirmOpen).toBe(false);
    });
  });

  describe("followUpArmRequested", () => {
    it("carries the issue the shortcut was pressed for", () => {
      const state = useKeyboardStore.getState();
      state.setFollowUpArmRequested("issue-7");
      expect(useKeyboardStore.getState().followUpArmRequested).toBe("issue-7");

      // The consumer clears it, so a failed arm cannot re-fire on the next render.
      state.setFollowUpArmRequested(null);
      expect(useKeyboardStore.getState().followUpArmRequested).toBeNull();
    });

    it("does not make the store think a dialog is open", () => {
      // The flag is a one-shot request, not a modal. Treating it as one would
      // mute the keyboard until the next unrelated picker closed.
      useKeyboardStore.getState().setFollowUpArmRequested("issue-7");
      expect(useKeyboardStore.getState().isAnyPickerOpen()).toBe(false);
    });
  });

  describe("advanceFromIssueId", () => {
    it("carries the issue an action settled on until the queue resolves it", () => {
      const state = useKeyboardStore.getState();
      state.requestAdvance("issue-9");
      expect(useKeyboardStore.getState().advanceFromIssueId).toBe("issue-9");

      state.clearAdvance();
      expect(useKeyboardStore.getState().advanceFromIssueId).toBeNull();
    });

    it("does not make the store think a dialog is open", () => {
      useKeyboardStore.getState().requestAdvance("issue-9");
      expect(useKeyboardStore.getState().isAnyPickerOpen()).toBe(false);
    });
  });

  describe("isAnyPickerOpen", () => {
    it("returns false initially", () => {
      expect(useKeyboardStore.getState().isAnyPickerOpen()).toBe(false);
    });

    it.each(["labels", "assignees", "snooze", "presets"] as const)(
      "mutes shortcuts when the %s picker is open",
      (kind) => {
        useKeyboardStore.getState().setTriagePicker({ kind, issueId: "issue-7" });
        expect(useKeyboardStore.getState().isAnyPickerOpen()).toBe(true);
      }
    );

    it("returns true when the saved-reply picker is open", () => {
      // The dialog's buttons are not editable elements, so without this flag a
      // shortcut fired while it was open would act on the issue behind it.
      useKeyboardStore.getState().setSavedReplyPickerOpen(true);
      expect(useKeyboardStore.getState().isAnyPickerOpen()).toBe(true);
    });

    it("returns true when the follow-up details panel is open", () => {
      useKeyboardStore.getState().setFollowUpPanelOpen(true);
      expect(useKeyboardStore.getState().isAnyPickerOpen()).toBe(true);
    });

    it("returns true when the triage menu is open", () => {
      // The menu's items are not editable elements, so without this flag a
      // shortcut would act on the issue behind the open menu.
      useKeyboardStore.getState().setTriageMenuOpen(true);
      expect(useKeyboardStore.getState().isAnyPickerOpen()).toBe(true);
    });

    it("returns true when the bulk-dismiss confirmation is open", () => {
      useKeyboardStore.getState().setBulkConfirmOpen(true);
      expect(useKeyboardStore.getState().isAnyPickerOpen()).toBe(true);
    });

    it("returns false again once every picker is closed", () => {
      const state = useKeyboardStore.getState();
      state.setTriagePicker({ kind: "presets", issueId: "issue-7" });
      state.setTriagePicker(null);
      expect(useKeyboardStore.getState().isAnyPickerOpen()).toBe(false);
    });
  });

  describe("reset", () => {
    it("resets state to initial values", () => {
      const state = useKeyboardStore.getState();
      state.setQueueCursor({ issueId: "issue-7", index: 1 });
      state.toggleOverlay();
      state.setTriagePicker({ kind: "presets", issueId: "issue-7" });
      state.setSavedReplyPickerOpen(true);
      state.setFollowUpPanelOpen(true);
      state.setTriageMenuOpen(true);
      state.setBulkConfirmOpen(true);
      state.setFollowUpArmRequested("issue-7");
      state.requestAdvance("issue-9");
      state.setDetailOpen(false);

      state.reset();

      const newState = useKeyboardStore.getState();
      expect(newState.queueCursor).toBeNull();
      expect(newState.detailOpen).toBe(true);
      expect(newState.overlayOpen).toBe(false);
      expect(newState.triagePicker).toBeNull();
      expect(newState.savedReplyPickerOpen).toBe(false);
      expect(newState.followUpPanelOpen).toBe(false);
      expect(newState.triageMenuOpen).toBe(false);
      expect(newState.bulkConfirmOpen).toBe(false);
      expect(newState.followUpArmRequested).toBeNull();
      expect(newState.advanceFromIssueId).toBeNull();
    });

    it("leaves no dialog flag set, so the keyboard is not muted after a sign-out", () => {
      const state = useKeyboardStore.getState();
      state.setSavedReplyPickerOpen(true);
      state.setFollowUpPanelOpen(true);
      state.setTriageMenuOpen(true);

      state.reset();

      expect(useKeyboardStore.getState().isAnyPickerOpen()).toBe(false);
    });
  });
});
