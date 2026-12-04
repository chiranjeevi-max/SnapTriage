/**
 * @module repos/components/app-shell
 *
 * Application shell layout with sidebar navigation, connected repo list,
 * user menu, theme toggle, and keyboard shortcut button.
 * Wraps the main content area for all authenticated (app) routes.
 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Inbox, FolderGit2, Settings, Keyboard, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Wordmark } from "@/components/brand";
import { UserMenu } from "@/features/auth/components/user-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useKeyboardStore } from "@/features/keyboard";
import { DensityControl } from "@/features/inbox/components/density-control";
import { useConnectedRepos } from "@/features/repos/use-connected-repos";
import { repoShortName } from "@/features/repos/repo-label";
import { Machine } from "@/components/machine";
import { GitLabIcon } from "@/components/icons/gitlab-icon";
import { GitHubIcon } from "@/components/icons/github-icon";

/** Sidebar navigation links. */
const navItems = [
  { href: "/inbox", label: "Inbox", icon: Inbox },
  { href: "/repos", label: "Repos", icon: FolderGit2 },
  { href: "/settings", label: "Settings", icon: Settings },
];

/**
 * Application shell with sidebar navigation, connected repos, and user menu.
 * Uses TanStack Query to cache connected repos for efficient sidebar rendering.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const toggleOverlay = useKeyboardStore((s) => s.toggleOverlay);
  const setPaletteOpen = useKeyboardStore((s) => s.setPaletteOpen);

  const { data: repos = [] } = useConnectedRepos();

  return (
    <div className="app-shell">
      {/* Sidebar */}
      <aside className="app-sidebar" aria-label="Main navigation">
        <div className="app-brand">
          <Wordmark href="/inbox" size="sm" />
        </div>

        {/* Navigation */}
        <nav className="app-navigation" aria-label="App navigation">
          {navItems.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "app-nav-link",
                  active
                    ? "is-active text-foreground"
                    : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Connected repos */}
        {repos.length > 0 && (
          <div className="app-repositories">
            <p className="mb-2 flex items-center justify-between px-2 text-[11px] font-medium text-muted-foreground">
              Repositories <Machine>{repos.length}</Machine>
            </p>
            <div className="space-y-px">
              {repos.map((repo) => (
                <div
                  key={repo.id}
                  className="flex min-w-0 items-center gap-2 rounded px-2 py-1 text-[11px] text-muted-foreground"
                  title={repo.fullName}
                >
                  {repo.provider === "github" ? (
                    <GitHubIcon className="h-3 w-3 shrink-0" />
                  ) : (
                    <GitLabIcon className="h-3 w-3 shrink-0" />
                  )}
                  {/* The tail of the slug, not the head: `acme/core-api` and
                      `acme/web-client` differ at the end, so truncating the
                      middle of 12 similar slugs produced 12 identical strings.
                      The owner is recoverable from the title and /repos. */}
                  <span className="min-w-0 flex-1 truncate font-mono" aria-label={repo.fullName}>
                    {repoShortName(repo.fullName)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* User menu at bottom */}
        <div className="app-sidebar-footer">
          <div className="flex items-center justify-between">
            <UserMenu />
            <div className="flex items-center gap-0.5">
              <DensityControl />
              {pathname === "/inbox" && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="h-8 w-8 text-muted-foreground"
                      onClick={(event) => {
                        event.currentTarget.focus();
                        setPaletteOpen(true);
                      }}
                      aria-label="Command palette"
                    >
                      <Search className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top">
                    Commands <span className="ml-1 font-mono">⌘K</span>
                  </TooltipContent>
                </Tooltip>
              )}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="h-8 w-8 text-muted-foreground"
                    onClick={toggleOverlay}
                  >
                    <Keyboard className="h-4 w-4" />
                    <span className="sr-only">Keyboard shortcuts</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top">
                  Keyboard shortcuts <span className="ml-1 font-mono">?</span>
                </TooltipContent>
              </Tooltip>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main id="main-content" className="app-shell-content">
        {children}
      </main>
    </div>
  );
}
