import type { Plugin } from "vite";

/** True if the line carries a placeholder/sample marker once known false positives are removed. */
export function hasMarker(line: string): boolean;

/** Vite build plugin: fails the build when a served file carries a marker. */
export default function servedContentGuard(): Plugin;
