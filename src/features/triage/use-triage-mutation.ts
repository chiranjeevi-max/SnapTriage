/**
 * @module triage/use-triage-mutation
 * Writes direct triage changes and reverses entries from either undo stack.
 */
"use client";

import { toast } from "sonner";
import { useKeyboardStore } from "@/features/keyboard/keyboard-store";
import { useIssueWrite } from "@/features/triage/optimistic-triage";
import { recordTriageUndo } from "@/features/triage/use-undo";
import type { TriageAction, TriageWrite } from "@/features/triage/types";

type TriageMutationInput = Omit<TriageAction, "previousPayload"> & {
  batch?: boolean;
  undo?: boolean;
  advanceAfterSuccess?: boolean;
};

async function patchIssue(input: TriageMutationInput): Promise<TriageWrite> {
  const { issueId, payload, batch } = input;
  const response = await fetch(`/api/issues/${issueId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, batch }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `The server rejected the change (${response.status}).`);
  }
  return response.json();
}

export function useTriageMutation() {
  const triage = useIssueWrite({
    request: patchIssue,
    optimisticPayload: (input) => input.payload,
    onSuccess: (write, input) => {
      if (write.warning) toast.warning(write.warning);

      if (input.undo) {
        toast(input.description);
        return;
      }

      recordTriageUndo(input.issueId, write, input.description, undoAction);
      if (write.mode === "batch") toast("Change staged");
      if (input.advanceAfterSuccess) useKeyboardStore.getState().requestAdvance(input.issueId);
    },
    onError: (error, input) => {
      toast.error("Failed to update issue", {
        description: error.message || "The provider did not accept the change.",
        action: { label: "Retry", onClick: () => triage.mutate(input) },
      });
    },
  });

  function undoAction(action: TriageAction, batch?: boolean) {
    triage.mutate({
      issueId: action.issueId,
      payload: action.previousPayload,
      description: batch ? "Undid staged change" : "Undid last action",
      batch,
      undo: true,
    });
  }

  return { ...triage, undoAction };
}
