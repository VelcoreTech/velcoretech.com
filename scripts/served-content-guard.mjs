// Served-content guard: fails `vite build` (locally, in deploy.sh and in CI) if a
// file that ends up on the website still carries placeholder / sample markers.
//
// "Served" means: every source module Rollup actually bundles (read from disk, so
// comments count — the 2026 case-study page was flagged only in a comment), plus
// index.html and everything under public/ (copied to dist/ verbatim). Files in the
// repo that nothing imports (e.g. an unpublished post kept for a rewrite) are not
// served and are not checked.
import fs from "node:fs";
import path from "node:path";

const MARKERS = [
  /placeholder/i,
  /sample post/i,
  /replace\b.{0,100}?\bbefore deploy/i,
  /realistic-feeling/i,
  /anonymi[sz]ed templates?/i,
];

// Known false positives, removed from a line before the markers are tested.
const ALLOWED = [
  /placeholder\??\s*[=:]/gi,          // form props (placeholder="…"), TS prop types, Tailwind `placeholder:` variant
  /:{1,2}placeholder\b/gi,            // CSS ::placeholder
  /data-\[placeholder\]|\[data-placeholder\]|data-placeholder/gi, // Radix Select state attribute
  /placeholder-shown/gi,              // CSS :placeholder-shown
  /Tiny placeholder - loads instantly/g, // Home hero: blurred low-res image shown while the hero loads
];

const TEXT_EXT = /\.(?:[cm]?[jt]sx?|css|html?|xml|txt|json|svg|md|webmanifest)$/i;

/** True if the line carries a marker once the known false positives are removed. */
export function hasMarker(line) {
  let rest = line;
  for (const a of ALLOWED) rest = rest.replace(a, "");
  return MARKERS.some((re) => re.test(rest));
}

function scan(file, root, hits) {
  if (!TEXT_EXT.test(file) || !fs.existsSync(file)) return;
  fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    if (hasMarker(line)) hits.push(`${path.relative(root, file)}:${i + 1}: ${line.trim().slice(0, 160)}`);
  });
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    e.isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}

export default function servedContentGuard() {
  let root;
  return {
    name: "served-content-guard",
    apply: "build",
    configResolved(c) { root = c.root; },
    generateBundle(_opts, bundle) {
      const files = new Set([path.join(root, "index.html"), ...walk(path.join(root, "public"))]);
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        for (const id of Object.keys(chunk.modules)) {
          const f = id.split("?")[0];
          if (f.startsWith(root) && !f.includes("node_modules")) files.add(f);
        }
      }
      const hits = [];
      for (const f of files) scan(f, root, hits);
      if (hits.length) {
        this.error(
          `served-content-guard: ${hits.length} placeholder/sample marker(s) in served files.\n` +
          hits.map((h) => "  " + h).join("\n") +
          "\nReplace the content with real, verified material or stop serving the file. " +
          "If it is a genuine false positive, add a narrow pattern to ALLOWED in scripts/served-content-guard.mjs.",
        );
      }
      this.info?.(`served-content-guard: ${files.size} served files clean`);
    },
  };
}
