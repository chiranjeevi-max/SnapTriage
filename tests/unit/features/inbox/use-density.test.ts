/**
 * @module tests/unit/features/inbox/use-density
 *
 * The queue's row density is presentation state that must survive a reload but
 * never break the queue: storage can be blocked, hold junk, or be missing.
 */
/* @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DENSITIES, useDensity, writeDensity } from "@/features/inbox/use-density";

const KEY = "snaptriage:density";

describe("queue density", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("offers exactly the three levels the row CSS implements", () => {
    expect(DENSITIES.map((option) => option.value)).toEqual(["comfortable", "compact", "dense"]);
    expect(DENSITIES.map((option) => option.label)).toEqual(["Comfortable", "Compact", "Dense"]);
  });

  it("persists the chosen level", () => {
    writeDensity("dense");
    expect(window.localStorage.getItem(KEY)).toBe("dense");

    writeDensity("comfortable");
    expect(window.localStorage.getItem(KEY)).toBe("comfortable");
  });

  it("keeps the session choice when storage refuses a write", () => {
    window.localStorage.setItem(KEY, "compact");
    const { result } = renderHook(useDensity);
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is full", "QuotaExceededError");
    });
    try {
      act(() => writeDensity("dense"));
      expect(setItem).toHaveBeenCalledWith(KEY, "dense");
      expect(window.localStorage.getItem(KEY)).toBe("compact");
      expect(result.current).toBe("dense");
    } finally {
      setItem.mockRestore();
    }

    window.localStorage.setItem(KEY, "comfortable");
    act(() =>
      window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue: "comfortable" }))
    );
    expect(result.current).toBe("comfortable");
  });

  it("keeps the last read value when storage becomes inaccessible", () => {
    window.localStorage.setItem(KEY, "dense");
    expect(renderHook(useDensity).result.current).toBe("dense");
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage is blocked", "SecurityError");
    });
    try {
      expect(renderHook(useDensity).result.current).toBe("dense");
      expect(getItem).toHaveBeenCalledWith(KEY);
    } finally {
      getItem.mockRestore();
    }
  });
});
