/**
 * @module triage/components/sync-status
 * Displays the last sync time across all repositories and provides a manual
 * refresh button. Shows a spinner while a sync is in progress.
 */
"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Kbd } from "@/features/keyboard";
import { useSyncStatus, useSync } from "@/features/inbox/use-issues";
import { formatRelativeTime } from "@/lib/utils";

/** Formats last sync time using the shared utility, with sync-specific labels. */
const formatSyncTime = (isoStr: string | null) =>
  formatRelativeTime(isoStr, { suffix: true, nowLabel: "Just synced" });

/**
 * Sync status indicator and manual refresh button.
 * Shows the most recent sync time across all repos and triggers
 * a full sync when clicked. Keyboard shortcut: `R`.
 *
 * @returns The sync status button wrapped in a tooltip.
 */
export function SyncStatus() {
  const { data: statuses, isError } = useSyncStatus();
  const sync = useSync();

  // "Never" reads as a refusal or a filter, not a status. The button's job is
  // to sync, so an unsynced queue names that action instead of the absence.
  const lastSynced = statuses?.reduce<string | null>((latest, s) => {
    if (!s.lastSyncedAt) return latest;
    if (!latest) return s.lastSyncedAt;
    return new Date(s.lastSyncedAt) > new Date(latest) ? s.lastSyncedAt : latest;
  }, null);

  // While the status query is still loading, `lastSynced` is null for lack of
  // data rather than because nothing has synced. A failed query also leaves it
  // undefined, so the error gets its own label instead of reading as loading.
  const label =
    statuses === undefined
      ? isError
        ? "Sync failed"
        : "Sync"
      : lastSynced
        ? formatSyncTime(lastSynced)
        : "Sync now";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => sync.mutate(undefined)}
          disabled={sync.isPending}
          className="h-9 gap-2 rounded-md border bg-card px-3 text-xs text-muted-foreground"
        >
          {sync.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          <span className="sr-only sm:not-sr-only">{label}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent className="flex items-center gap-1.5">
        <span>Check for new issues</span>
        <Kbd>R</Kbd>
      </TooltipContent>
    </Tooltip>
  );
}
