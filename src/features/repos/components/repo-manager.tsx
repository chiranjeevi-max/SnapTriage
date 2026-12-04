/**
 * @module repos/components/repo-manager
 *
 * Repository management page component. Shows two working sections:
 * 1. **Connected Repositories**: list of tracked repos with disconnect buttons
 * 2. **Add Repository**: tabbed browser (GitHub/GitLab) to discover and connect new repos
 */
"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2, Plug, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { GitLabIcon } from "@/components/icons/gitlab-icon";
import { GitHubIcon } from "@/components/icons/github-icon";
import { devAvailableRepos, readDataMode } from "@/features/dev-tools/data-mode";
import { CONNECTED_REPOS_KEY, useConnectedRepos } from "@/features/repos/use-connected-repos";
import type { AvailableRepo } from "@/features/repos/fetch-available-repos";

/**
 * Full repo management UI with connected list and provider-tabbed browser.
 * Handles connect/disconnect operations with optimistic UI updates.
 */
export function RepoManager() {
  const queryClient = useQueryClient();
  const [activeProvider, setActiveProvider] = useState<"github" | "gitlab">("github");
  const [connectingRepo, setConnectingRepo] = useState<string | null>(null);

  // The sidebar reads the same query, so both stay in step after a change.
  const {
    data: connected = [],
    isLoading: loadingConnected,
    isError: connectedError,
    refetch: refetchConnected,
  } = useConnectedRepos();

  const {
    data: available = [],
    isFetching: loadingAvailable,
    error: availableError,
    refetch: refetchAvailable,
  } = useQuery<AvailableRepo[]>({
    queryKey: ["available-repos", activeProvider],
    queryFn: async () => {
      const fixture = await devAvailableRepos(readDataMode());
      if (fixture) return fixture;
      const res = await fetch(`/api/repos/available?provider=${activeProvider}`);
      // A failed request must reject, not resolve to an empty array. The old
      // `res.ok ? res.json() : []` turned a provider 500 into "your account has
      // no repositories", which sends the user to check their account instead
      // of retrying the thing that actually failed.
      if (!res.ok) {
        throw new Error(
          res.status === 401 || res.status === 403
            ? "Your token cannot list repositories for this provider."
            : `The provider did not return your repositories (${res.status}).`
        );
      }
      return res.json();
    },
    staleTime: 60_000,
    retry: false,
  });

  function handleTabChange(value: string) {
    setActiveProvider(value as "github" | "gitlab");
  }

  async function handleConnect(repo: AvailableRepo) {
    setConnectingRepo(repo.fullName);
    const res = await fetch("/api/repos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: repo.provider, owner: repo.owner, name: repo.name }),
    });
    if (res.ok) {
      await queryClient.invalidateQueries({ queryKey: CONNECTED_REPOS_KEY });
      await queryClient.invalidateQueries({ queryKey: ["available-repos"] });
    }
    setConnectingRepo(null);
  }

  async function handleDisconnect(id: string) {
    await fetch(`/api/repos/${id}`, { method: "DELETE" });
    await queryClient.invalidateQueries({ queryKey: CONNECTED_REPOS_KEY });
  }

  const connectedFullNames = new Set(connected.map((r) => r.fullName));

  return (
    <div className="space-y-10">
      {/* Connected repos */}
      <section className="grid gap-5 lg:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] lg:gap-8">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Connected repositories</h2>
        </div>
        <div className="min-w-0">
          {loadingConnected ? (
            <div className="space-y-3" aria-label="Loading connected repositories">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : connectedError && connected.length === 0 ? (
            <EmptyState
              icon={<Plug className="h-5 w-5" />}
              title="Could not load repositories"
              description="The repository list did not come back. Try again; the rest of the page still works."
              action={
                <Button size="sm" variant="outline" onClick={() => void refetchConnected()}>
                  Try again
                </Button>
              }
              className="items-start border-y py-8 text-left"
            />
          ) : connected.length === 0 ? (
            <EmptyState
              icon={<Plug className="h-5 w-5" />}
              title="No repositories connected"
              description="Connect one below and its issues land in your inbox."
              className="items-start border-y py-8 text-left"
            />
          ) : (
            <div className="space-y-3">
              {connectedError && (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-muted-foreground"
                >
                  <span>
                    Could not refresh the repository list. Showing the last known repositories.
                  </span>
                  <Button size="sm" variant="outline" onClick={() => void refetchConnected()}>
                    Try again
                  </Button>
                </div>
              )}
              <div className="divide-y border-y">
                {connected.map((repo) => (
                  <div
                    key={repo.id}
                    className="flex flex-col items-start justify-between gap-3 py-4 sm:flex-row"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <ProviderIcon provider={repo.provider} />
                      <div className="min-w-0 flex-1">
                        <p
                          className="break-words font-mono text-sm font-medium [overflow-wrap:anywhere]"
                          title={repo.fullName}
                        >
                          {repo.fullName}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                          <PermissionBadge permission={repo.permission} />
                          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                            <RefreshCw className="h-3 w-3" />
                            Auto-sync {repo.syncEnabled ? "on" : "off"}
                          </span>
                        </div>
                      </div>
                    </div>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Disconnect ${repo.fullName}`}
                          className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive active:bg-muted"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle className="pr-6 [overflow-wrap:anywhere]">
                            Disconnect {repo.fullName}?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            This removes the cached issues and triage state for this repository. You
                            can reconnect it later, but the triage data is gone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDisconnect(repo.id)}>
                            Disconnect
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Browse available repos */}
      <section className="grid gap-5 border-t pt-10 lg:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] lg:gap-8">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Add a repository</h2>
        </div>
        <div className="min-w-0">
          <Tabs defaultValue="github" onValueChange={handleTabChange}>
            <TabsList className="h-10 gap-1 rounded-md border bg-muted/50 p-1">
              <TabsTrigger value="github">
                <GitHubIcon className="h-3.5 w-3.5" />
                GitHub
              </TabsTrigger>
              <TabsTrigger value="gitlab">
                <GitLabIcon className="h-3.5 w-3.5" />
                GitLab
              </TabsTrigger>
            </TabsList>

            <TabsContent value={activeProvider} className="mt-5">
              {loadingAvailable && (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground motion-reduce:animate-none" />
                  <span className="ml-2 text-sm text-muted-foreground">Loading repositories…</span>
                </div>
              )}

              {!loadingAvailable && availableError && (
                <ErrorState
                  kind="recoverable"
                  title="Could not reach the provider"
                  description={
                    availableError instanceof Error
                      ? availableError.message
                      : "The request for your repositories failed."
                  }
                  action={
                    <Button size="sm" variant="outline" onClick={() => void refetchAvailable()}>
                      Try again
                    </Button>
                  }
                  className="py-10"
                />
              )}

              {!loadingAvailable && !availableError && available.length === 0 && (
                <EmptyState
                  icon={<Plug className="h-5 w-5" />}
                  title="No repositories found"
                  description={`No ${activeProvider} repositories were returned for this account.`}
                  className="py-10"
                />
              )}

              {!loadingAvailable && !availableError && available.length > 0 && (
                <div className="max-h-[32rem] divide-y overflow-y-auto border-y">
                  {available.map((repo) => {
                    const isConnected = connectedFullNames.has(repo.fullName);
                    return (
                      <div
                        key={repo.fullName}
                        className="flex flex-col items-start justify-between gap-3 py-4 sm:flex-row"
                      >
                        <div className="min-w-0 flex-1">
                          <p
                            className="break-words font-mono text-sm font-medium [overflow-wrap:anywhere]"
                            title={repo.fullName}
                          >
                            {repo.fullName}
                          </p>
                          {repo.description && (
                            <p
                              className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground"
                              title={repo.description}
                            >
                              {repo.description}
                            </p>
                          )}
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <PermissionBadge permission={repo.permission} />
                            {repo.isPrivate && <PrivateBadge />}
                          </div>
                        </div>
                        <Button
                          variant={isConnected ? "secondary" : "outline"}
                          size="sm"
                          disabled={isConnected || connectingRepo === repo.fullName}
                          onClick={() => handleConnect(repo)}
                          className="h-8 shrink-0 gap-1.5 px-3 text-xs active:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {connectingRepo === repo.fullName ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
                          ) : isConnected ? (
                            "Connected"
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5" />
                              Add
                            </>
                          )}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </section>
    </div>
  );
}

/** Chip showing repo permission level (admin/write/read). */
function PermissionBadge({ permission }: { permission: string }) {
  return (
    <span className="shrink-0 rounded border bg-muted/40 px-2 py-0.5 text-xs leading-4 text-muted-foreground">
      {permission}
    </span>
  );
}

/** Chip marking a repository as private. */
function PrivateBadge() {
  return (
    <span className="shrink-0 rounded border bg-muted/40 px-2 py-0.5 text-xs leading-4 text-muted-foreground">
      private
    </span>
  );
}

/** Renders the GitHub or GitLab icon based on provider name. */
function ProviderIcon({ provider }: { provider: string }) {
  if (provider === "github") {
    return <GitHubIcon className="mt-0.5 h-4 w-4 shrink-0" />;
  }
  return <GitLabIcon className="mt-0.5 h-4 w-4 shrink-0" />;
}
