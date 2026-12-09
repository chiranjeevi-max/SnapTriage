/**
 * @module keyboard/keyboard-store
 *
 * Zustand store for keyboard-driven UI state.
 *
 * Holds the queue cursor, overlay toggle, and picker targets. The store is consumed by the inbox view, keyboard shortcut
 * hooks, and triage picker components.
 */
import { create } from "zustand";

export interface QueueCursor {
  issueId: string;
  index: number;
}

export type TriagePicker = "labels" | "assignees" | "snooze" | "presets";
type PickerTarget = { kind: TriagePicker; issueId: string; opener?: HTMLElement };

/**
 * Shape of the keyboard store state and actions.
 * State is intentionally flat for performance; Zustand selectors
 * re-render components only when their selected slice changes.
 */
interface KeyboardState {
  queueCursor: QueueCursor | null;
  /**
   * Whether the reading pane shows its issue.
   *
   * Separate from the selection so closing the pane keeps the queue cursor.
   * `j`/`k`, selecting a row, or pressing Enter reopens it; repositioning after
   * a filter or sort, and the advance after triage, move the cursor without
   * reopening. Closing only changes this flag.
   */
  detailOpen: boolean;
  overlayOpen: boolean;
  /**
   * Whether the command palette is open.
   *
   * The palette is the one surface opened by a modifier chord. It is a flag
   * here rather than local state so the triage actions, which live in the
   * inbox, can run from a command inside it.
   */
  paletteOpen: boolean;
  triagePicker: PickerTarget | null;
  savedReplyPickerOpen: boolean;
  followUpPanelOpen: boolean;
  /**
   * Whether the detail pane's triage menu is open.
   *
   * A dropdown is not an editable element and Radix does not trap focus the
   * way a dialog does, so without this flag a `d` pressed while choosing
   * "Snooze" would dismiss the issue behind the menu.
   */
  triageMenuOpen: boolean;
  /** Whether the bulk-dismiss confirmation is open. */
  bulkConfirmOpen: boolean;
  /**
   * The issue the `follow-up` shortcut was pressed for, or `null`.
   *
   * Carries the id rather than a boolean because the request outlives the
   * selection that produced it: a control for a different issue mounts during a
   * pane load, and a bare flag would let it arm the wrong issue. The control only
   * consumes a request naming its own issue, and clears it when it does.
   */
  followUpArmRequested: string | null;
  /**
   * The issue an action just settled on, waiting for the queue to advance past it.
   *
   * The list decides whether advancing is right: a dismissed row in the All
   * filter stays put, so the cursor must move; a closed row leaves the queue, so
   * the next row already holds the index and moving would skip it. The action
   * cannot know which, because the optimistic update lands before the mutation
   * settles. The inbox resolves the request against the list it renders.
   */
  advanceFromIssueId: string | null;
  requestAdvance: (issueId: string) => void;
  clearAdvance: () => void;
  setQueueCursor: (cursor: QueueCursor | null) => void;
  setDetailOpen: (open: boolean) => void;
  toggleOverlay: () => void;
  setPaletteOpen: (open: boolean) => void;
  setTriagePicker: (target: PickerTarget | null) => void;
  setSavedReplyPickerOpen: (open: boolean) => void;
  setFollowUpPanelOpen: (open: boolean) => void;
  setTriageMenuOpen: (open: boolean) => void;
  setBulkConfirmOpen: (open: boolean) => void;
  setFollowUpArmRequested: (issueId: string | null) => void;
  isAnyPickerOpen: () => boolean;
  reset: () => void;
}

/** Global keyboard/UI state store. */
export const useKeyboardStore = create<KeyboardState>((set, get) => ({
  queueCursor: null,
  detailOpen: true,
  overlayOpen: false,
  paletteOpen: false,
  triagePicker: null,
  savedReplyPickerOpen: false,
  followUpPanelOpen: false,
  triageMenuOpen: false,
  bulkConfirmOpen: false,
  followUpArmRequested: null,
  advanceFromIssueId: null,

  setQueueCursor: (queueCursor) => set({ queueCursor }),
  setDetailOpen: (open) => set({ detailOpen: open }),

  toggleOverlay: () => set((state) => ({ overlayOpen: !state.overlayOpen })),
  setPaletteOpen: (open) => set({ paletteOpen: open }),

  setTriagePicker: (triagePicker) => set({ triagePicker }),
  setSavedReplyPickerOpen: (open) => set({ savedReplyPickerOpen: open }),
  setFollowUpPanelOpen: (open) => set({ followUpPanelOpen: open }),
  setTriageMenuOpen: (open) => set({ triageMenuOpen: open }),
  setBulkConfirmOpen: (open) => set({ bulkConfirmOpen: open }),
  setFollowUpArmRequested: (issueId) => set({ followUpArmRequested: issueId }),
  requestAdvance: (issueId) => set({ advanceFromIssueId: issueId }),
  clearAdvance: () => set({ advanceFromIssueId: null }),

  // The two dialogs that belong to the reply surface are counted here even
  // though they are not triage controls: their buttons are not editable
  // elements, so without these flags a `d` pressed while choosing a template or
  // reading follow-up details would dismiss the issue behind the dialog.
  isAnyPickerOpen: () => {
    const s = get();
    return (
      s.triagePicker !== null ||
      s.savedReplyPickerOpen ||
      s.followUpPanelOpen ||
      s.triageMenuOpen ||
      s.bulkConfirmOpen
    );
  },

  reset: () =>
    set({
      queueCursor: null,
      detailOpen: true,
      overlayOpen: false,
      paletteOpen: false,
      triagePicker: null,
      savedReplyPickerOpen: false,
      followUpPanelOpen: false,
      triageMenuOpen: false,
      bulkConfirmOpen: false,
      followUpArmRequested: null,
      advanceFromIssueId: null,
    }),
}));
