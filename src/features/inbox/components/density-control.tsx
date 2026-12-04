/**
 * @module inbox/components/density-control
 *
 * Three row heights for the queue.
 *
 * Density is a reading preference, not a feature: a maintainer scanning 20
 * issues wants 20 on screen, and a first-run reader wants room between lines.
 * It lives in the sidebar footer and the toolbar as one quiet menu so it never
 * competes with triage actions, and it applies to the queue only. The reading
 * pane keeps a readable measure at every setting.
 */
"use client";

import { AlignJustify, List, Rows3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DENSITIES, useDensity, writeDensity, type Density } from "@/features/inbox/use-density";

const ICONS: Record<Density, React.ReactNode> = {
  comfortable: <Rows3 className="h-4 w-4" />,
  compact: <List className="h-4 w-4" />,
  dense: <AlignJustify className="h-4 w-4" />,
};

/**
 * Row-density picker.
 *
 * @returns A 32px icon button that opens a radio menu.
 */
export function DensityControl() {
  const density = useDensity();
  const current = DENSITIES.find((option) => option.value === density);

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="h-8 w-8 text-muted-foreground"
              aria-label={`Row density: ${current?.label ?? "Compact"}`}
            >
              {ICONS[density]}
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Row density</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Row density</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={density}
          onValueChange={(next) => writeDensity(next as Density)}
        >
          {DENSITIES.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              <span className="flex items-center gap-2">
                {ICONS[option.value]}
                {option.label}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
