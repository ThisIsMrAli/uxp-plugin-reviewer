import fs from "node:fs";
import path from "node:path";

const runtimeExtensions = /\.(?:[cm]?[jt]sx?|vue|svelte)$/i;
const skipDirs = new Set(["node_modules", "dist", "build", "release", "coverage", "test", "tests", "fixtures", "__tests__"]);
const literalNodeImport = /(?:\brequire\s*\(\s*|\bimport\s*\(\s*|\bfrom\s+|\bimport\s+)["'](node:[^"'\s]+)["']/g;

export function reviewSource(project, manifest, sources) {
  const findings = [];
  let examined = 0;
  let omitted = 0;
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || skipDirs.has(entry.name) || entry.name === "webview-ui") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(full);
      } else if (entry.isFile() && runtimeExtensions.test(entry.name) && !/\.(?:test|spec|config|d)\./i.test(entry.name)) {
        if (examined >= 600 || fs.statSync(full).size > 512 * 1024) {
          omitted += 1;
          continue;
        }
        examined += 1;
        const file = path.relative(project, full);
        const body = fs.readFileSync(full, "utf8");
        const lines = body.split("\n");
        for (const [index, line] of lines.entries()) {
          for (const match of line.matchAll(literalNodeImport)) {
            findings.push({
              id: "node-runtime-import", severity: "warning", file, line: index + 1,
              message: `Review ${match[1]} in the shipping UXP bundle. A build-time Node import can be valid, but the native UXP runtime does not provide general Node built-ins.`,
              source: { kind: "review-pattern", url: sources.manifest }
            });
          }
        }
      }
    }
  }
  if (manifest) {
    const src = path.join(project, "src");
    const dir = fs.lstatSync(src, { throwIfNoEntry: false })?.isDirectory() ? src : project;
    visit(dir);
  }
  return { findings, examined, omitted };
}

export function checkEntryDocument(main, html, has, add) {
  if (typeof main !== "string" || typeof html !== "string") return;
  const directory = path.posix.dirname(main);
  // These are literal dependencies only. Resolve dynamically loaded files during the walkthrough.
  const pattern = /<script\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']|<link\b(?=[^>]*?\brel\s*=\s*["']stylesheet["'])[^>]*?\bhref\s*=\s*["']([^"']+)["']/gi;
  const clean = html.replace(/<!--[\s\S]*?-->/g, "");
  for (const match of clean.matchAll(pattern)) {
    const ref = (match[1] || match[2]).trim();
    if (!ref || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) continue;
    const pathname = ref.split(/[?#]/)[0];
    if (!pathname) continue;
    let decoded;
    try { decoded = decodeURIComponent(pathname); } catch { continue; }
    const target = decoded.startsWith("/") ? path.posix.normalize(decoded).slice(1) : path.posix.join(directory, decoded);
    if (target.startsWith("../") || target === ".." || !has(target)) {
      add("entry-dependency-missing", "error", `The entry document references a missing local script or stylesheet: ${ref}.`);
    }
  }
}
