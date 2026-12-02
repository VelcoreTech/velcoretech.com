import { describe, it, expect } from "vitest";
import { hasMarker } from "./served-content-guard.mjs";

// The guard is the only thing standing between a "replace before deploy" comment
// and production. These cases are the real lines that shipped in 2026 plus the
// real false positives it must keep ignoring.
describe("served-content-guard", () => {
  it.each([
    " * Heads-up — placeholder content",
    " * The three studies below are anonymized templates with realistic-feeling but",
    " * SAMPLE POST — replace or expand before treating as final.",
    " * Replace each entry with real engagement data before deploy.",
    "<p>Placeholder</p>",
  ])("flags %s", (line) => {
    expect(hasMarker(line)).toBe(true);
  });

  it.each([
    '<Input placeholder="Your name" />',
    '<SelectValue placeholder="Select range" />',
    'className="placeholder:text-muted-foreground"',
    "input::placeholder { color: red }",
    "data-[placeholder]:text-muted-foreground",
    "{/* Tiny placeholder - loads instantly */}",
    "  placeholder?: string;",
    "const { char, hasFakeCaret, isActive } = inputOTPContext.slots[index];",
  ])("ignores %s", (line) => {
    expect(hasMarker(line)).toBe(false);
  });
});
