/**
 * @module presets/use-apply-preset
 * Applies the previewed preset through the same write and undo paths as direct triage.
 */
"use client";

import { toast } from "sonner";
import {
  describeResolution,
  type PresetResolution,
  type PreviewChange,
} from "@/features/presets/types";
import { readApiError } from "@/features/presets/api-error";
import { useIssueWrite } from "@/features/triage/optimistic-triage";
import { useTriageMutation } from "@/features/triage/use-triage-mutation";
import { recordTriageUndo } from "@/features/triage/use-undo";
import type { TriageWrite } from "@/features/triage/types";

export type ApplyPresetResult =
  { noChange: true } | (TriageWrite & { noChange: false; changes: PreviewChange[] });

export interface ApplyPresetInput {
  issueId: string;
  presetId: string;
  expectedUpdatedAt?: string;
  presetName: string;
  preview: PresetResolution;
  batch?: boolean;
}

async function applyPreset(input: ApplyPresetInput): Promise<ApplyPresetResult> {
  const { issueId, presetId, batch, expectedUpdatedAt } = input;
  const response = await fetch(`/api/issues/${issueId}/apply-preset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ presetId, batch, expectedUpdatedAt }),
  });
  if (!response.ok) throw new Error(await readApiError(response, "Failed to apply preset"));
  return response.json();
}

export function useApplyPreset() {
  const { undoAction } = useTriageMutation();
  return useIssueWrite({
    request: applyPreset,
    optimisticPayload: (input) => input.preview.payload,
    onSuccess: (result, input) => {
      if (result.noChange) {
        toast("Already applied", { description: "This issue already matches the preset." });
        return;
      }

      if (result.warning) toast.warning(result.warning);
      recordTriageUndo(input.issueId, result, `Applied "${input.presetName}"`, undoAction);
      if (result.mode === "batch") {
        toast(`Staged "${input.presetName}"`, {
          description: describeResolution({
            payload: result.applied,
            changes: result.changes,
            noChange: false,
          }),
        });
      }
    },
    onError: (error) => toast.error(error.message),
  });
}
