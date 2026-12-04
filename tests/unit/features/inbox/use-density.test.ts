/**
 * @module tests/unit/features/inbox/use-density
 *
 * The queue's row density is presentation state that must survive a reload but
 * never break the queue: storage can be blocked, hold junk, or be missing.
 */
/* @vitest-environment jsdom */
import { beforeEach, describe, expect, it } from "vitest";
import { DENSITIES, writeDensity } from "@/features/inbox/use-density";

const KEY = "snaptriage:density";

describe("queue density", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("offers exactly the three levels the row CSS implements", () => {
    expect(DENSITIES.map((option) => option.value)).toEqual(["comfortable", "compact", "dense"]);
    expect(DENSITIES.map((option) => option.label)).toEqual([
      "Comfortable",
      "Compact",
      "Dense",
    ]);
  });

  it("persists the chosen level", () => {
    writeDensity("dense");
    expect(window.localStorage.getItem(KEY)).toBe("dense");

    writeDensity("comfortable");
    expect(window.localStorage.getItem(KEY)).toBe("comfortable");
  });

  it("does not throw when storage refuses the write", () => {
    const original = window.localStorage.setItem;
    window.localStorage.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    expect(() => writeDensity("dense")).not.toThrow();
    window.localStorage.setItem = original;
  });
});
