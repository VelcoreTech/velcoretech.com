// SEO check on the BUILT site, rendered in a real browser.
//
// Titles and canonicals on this site are set client-side (react-helmet-async), so
// grepping source or raw HTML proves nothing. This serves dist/ with `vite preview`,
// renders every sitemap URL in headless Chrome, follows every internal link it
// finds, and FAILS on:
//   - a missing/empty title, a "404" title on a linked page, or a brand repeated
//     inside one title ("X | Brand | Brand");
//   - the same title on two different pages;
//   - a missing canonical, more than one, or one that is not this page's own URL;
//   - an internal link that lands on the NotFound page or a non-200 file;
//   - a sitemap URL that does not render.
// The NotFound page itself (noindex) is exempt from title/canonical rules.
//
// Usage: npm run build && node scripts/seo-check.mjs
// Env:   CHROME_PATH (default /usr/bin/google-chrome — preinstalled on GitHub's ubuntu runners)
import { spawn } from "node:child_process";
import fs from "node:fs";
import { chromium } from "playwright-core";

const PORT = 4173;
const LOCAL = `http://localhost:${PORT}`;
const sitemap = fs.readFileSync("dist/sitemap.xml", "utf8");
const locs = [...sitemap.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
if (!locs.length) { console.error("seo-check: dist/sitemap.xml has no <loc> entries"); process.exit(1); }
const ORIGIN = new URL(locs[0]).origin;
const norm = (p) => p.replace(/\/+$/, "") || "/";
const canonicalFor = (p) => ORIGIN + (p === "/" ? "/" : p);

// Own process group, so the whole tree (npx -> vite) is stopped on exit. If the
// port is taken, --strictPort makes OUR preview exit, and we refuse to run rather
// than silently crawl whatever else is listening there.
let preview = null;
let previewExited = false;
function startPreview() {
  preview = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], { stdio: "ignore", detached: true });
  preview.on("exit", () => { previewExited = true; });
}
const stop = () => { try { if (preview) process.kill(-preview.pid, "SIGTERM"); } catch { /* already gone */ } };
process.on("exit", stop);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit(130));

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    if (previewExited) throw new Error(`vite preview exited — is port ${PORT} already in use?`);
    try { if ((await fetch(LOCAL + "/")).ok && !previewExited) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("vite preview did not start");
}

const failures = [];
const fail = (path, msg) => failures.push(`${path}: ${msg}`);

(async () => {
  if (await fetch(LOCAL + "/").then(() => true, () => false)) {
    throw new Error(`something is already serving ${LOCAL}; stop it first (refusing to check the wrong site)`);
  }
  startPreview();
  await waitForServer();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", headless: true });
  const ctx = await browser.newContext();

  const fromSitemap = new Set(locs.map((u) => norm(new URL(u).pathname)));
  const queue = [...fromSitemap];
  const seen = new Set(queue);
  const linkedFrom = {};          // target path -> first page linking to it
  const pages = {};               // path -> { title, notFound }
  const files = new Set();        // non-route internal links (images, pdf, ...)

  while (queue.length) {
    const path = queue.shift();
    const page = await ctx.newPage();
    let status = 0;
    try {
      const resp = await page.goto(LOCAL + path, { waitUntil: "networkidle", timeout: 30000 });
      status = resp ? resp.status() : 0;
    } catch (e) { fail(path, `did not load (${e.message.split("\n")[0]})`); await page.close(); continue; }

    const info = await page.evaluate(() => ({
      title: document.title.trim(),
      canonicals: [...document.querySelectorAll('link[rel="canonical"]')].map((l) => l.getAttribute("href")),
      robots: [...document.querySelectorAll('meta[name="robots"]')].map((m) => m.content).pop() || "",
      links: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")),
    }));
    await page.close();

    const notFound = /noindex/.test(info.robots) && /^404\b/.test(info.title);
    pages[path] = { title: info.title, notFound };
    if (status !== 200) fail(path, `HTTP ${status}`);
    if (notFound) {
      if (fromSitemap.has(path)) fail(path, "listed in sitemap.xml but renders the NotFound page");
      if (linkedFrom[path]) fail(path, `broken internal link (linked from ${linkedFrom[path]})`);
      continue;
    }

    if (!info.title) fail(path, "missing <title>");
    const parts = info.title.split("|").map((s) => s.trim()).filter(Boolean);
    if (parts.length !== new Set(parts).size) fail(path, `title repeats a segment: "${info.title}"`);
    if (info.canonicals.length === 0) fail(path, "missing canonical");
    else if (info.canonicals.length > 1) fail(path, `${info.canonicals.length} canonicals: ${info.canonicals.join(", ")}`);
    else if (info.canonicals[0] !== canonicalFor(path)) fail(path, `canonical is ${info.canonicals[0]}, expected ${canonicalFor(path)}`);

    for (const href of info.links) {
      if (!href || /^(mailto:|tel:|#|javascript:)/.test(href)) continue;
      const u = new URL(href, ORIGIN + path);
      if (u.origin !== ORIGIN && u.origin !== LOCAL) continue;
      const target = norm(u.pathname);
      if (/\.[a-z0-9]{2,5}$/i.test(target)) { files.add(target); linkedFrom[target] ||= path; continue; }
      linkedFrom[target] ||= path;
      if (!seen.has(target)) { seen.add(target); queue.push(target); }
    }
  }

  for (const f of files) {
    const r = await fetch(LOCAL + f);
    if (r.status !== 200) fail(f, `broken file link, HTTP ${r.status} (linked from ${linkedFrom[f]})`);
  }

  const byTitle = {};
  for (const [p, v] of Object.entries(pages)) if (!v.notFound && v.title) (byTitle[v.title] ||= []).push(p);
  for (const [t, ps] of Object.entries(byTitle)) if (ps.length > 1) fail(ps.join(", "), `duplicate title "${t}"`);

  await browser.close();
  const n = Object.keys(pages).length;
  if (failures.length) {
    console.log(failures.map((f) => `::error title=SEO::${f}`).join("\n"));
    console.log(`\nseo-check: ${failures.length} problem(s) across ${n} rendered pages`);
    process.exit(1);
  }
  console.log(`seo-check: ${n} rendered pages, ${files.size} file links — titles, canonicals and internal links OK`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(2); });
