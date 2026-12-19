import fs from "node:fs";
import path from "node:path";
import { buildLibrary, findInLibrary, hostKey, HOSTS } from "./library.mjs";
import { projectManifest, readCcx, readJson, urls } from "./scan.mjs";
import { recordDocs, setStep } from "../runtime/lib/session.mjs";

const reviewPages = Object.entries(urls).map(([id, url]) => ({ title: `Adobe ${id} guidance`, url }));
const sectionsDir = (out) => path.join(out, "docs");

function hostsFrom(config, manifest, explicit) {
  let detected = manifest?.host;
  if (!detected && config.project && !explicit) {
    try {
      const selected = config.manifest || projectManifest(config.project);
      if (selected) detected = readJson(selected).host;
    } catch {
      // A scan will report the invalid or ambiguous manifest. Shared docs are still useful.
    }
  }
  const release = !explicit && config.ccx ? readCcx(config.ccx).manifest?.host : null;
  const items = explicit ? explicit.split(",") : [...new Set([detected, release].flat().map((host) => host?.app).filter(Boolean))];
  const hosts = [...new Set(["shared", ...items.map(hostKey).filter(Boolean)])];
  if (explicit && items.some((host) => !hostKey(host))) throw new Error(`Unknown host. Choose from ${Object.keys(HOSTS).join(", ")}.`);
  // Illustrator's upstream config is the shared UXP index, so download it once.
  return { hosts: hosts.filter((host) => host !== "ilst"), unsupported: items.filter((host) => !hostKey(host)) };
}

export async function refreshDocs(out, config, manifest, flags, { fetchImpl = globalThis.fetch } = {}) {
  const { hosts, unsupported } = hostsFrom(config, manifest, flags.host);
  const root = sectionsDir(out);
  const budgetMs = Number(flags.budget || 150) * 1000;
  if (!Number.isSafeInteger(budgetMs) || budgetMs < 5000 || budgetMs > 900_000) throw new Error("--budget must be 5 to 900 seconds.");
  setStep(out, "docs", "running", `Refreshing ${hosts.map((host) => HOSTS[host].label).join(", ")}`, { doing: "Reading Adobe documentation indexes" });
  const progress = new Map();
  let lastUpdate = 0;
  const libraries = await Promise.all(hosts.map((host) => buildLibrary({
    host, dir: path.join(root, host), fetchImpl, budgetMs,
    concurrency: Math.max(4, Math.floor(20 / hosts.length)), pageTimeoutMs: Math.min(budgetMs, 10_000),
    extraPages: host === "shared" ? reviewPages : [],
    fallbackPages: HOSTS[host].core.map((slug) => ({
      title: slug, url: HOSTS[host].config.replace(/config\.md$/, `${slug}/`)
    })),
    onProgress(tick) {
      progress.set(host, tick);
      if (Date.now() - lastUpdate < 1000) return;
      lastUpdate = Date.now();
      const known = [...progress.values()];
      setStep(out, "docs", "running", undefined, { doing: `${HOSTS[host].label} · ${tick.page}`, progress: {
        done: known.reduce((n, item) => n + item.done, 0),
        ...(known.length === hosts.length ? { total: known.reduce((n, item) => n + item.total, 0) } : {})
      }, silent: true });
    }
  })));
  const pages = libraries.flatMap((library) => [{
    id: `${library.host}/index`, url: library.indexUrl, freshness: library.indexStatus, error: library.listError
  }, ...library.pages.map((page) => ({ ...page, id: `${library.host}/${page.id}` }))]);
  const byStatus = (status) => pages.filter((page) => page.freshness === status).map((page) => page.id);
  const fresh = byStatus("fresh");
  const stale = byStatus("stale");
  const failed = byStatus("failed");
  const available = libraries.some((library) => library.fresh.length || library.stale.length);
  const complete = unsupported.length === 0 && libraries.every((library) => library.complete);
  // A small session record powers the dashboard. The complete inventory is in docs/ on disk.
  const reviewSources = new Set(Object.values(urls));
  const featured = pages.filter((page) => page.id.endsWith("/index") || reviewSources.has(page.url));
  const essential = [urls.review, urls.listing, urls.submissionReview];
  const needsRefresh = !fresh.length || (config.channel === "marketplace"
    && essential.some((url) => !featured.some((page) => page.url === url && page.freshness === "fresh")));
  recordDocs(out, { ok: available, needsRefresh, fresh, stale, failed, pages: featured, retrievedAt: new Date().toISOString() });
  if (needsRefresh) setStep(out, "docs", "running", "Fresh Adobe review guidance is incomplete. Use the live sources or record the access limitation.");
  const summary = { available, complete, unsupported, libraries: libraries.map(({ host, label, indexStatus, fresh, stale, failed }) => ({
    host, label, indexStatus, fresh: fresh.length, stale: stale.length, failed: failed.length, index: path.join(root, host, "INDEX.md")
  })) };
  fs.writeFileSync(path.join(root, "summary.json"), JSON.stringify(summary, null, 2));
  return summary;
}

export function findDocs(out, query, host) {
  if (!query?.trim()) throw new Error("Pass --query with a rule, term or API name.");
  const root = sectionsDir(out);
  if (!fs.existsSync(root)) throw new Error("Run docs first to build the searchable Adobe library.");
  const key = host && hostKey(host);
  if (host && !key) throw new Error(`Unrecognized host ${host}.`);
  const selected = !key ? fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    : key === "shared" || key === "ilst" ? ["shared"] : [key, "shared"];
  const results = selected.flatMap((section) => {
    const dir = path.join(root, section);
    if (!fs.existsSync(path.join(dir, "library.json"))) return [];
    const metadata = readJson(path.join(dir, "library.json"));
    const usable = new Map(metadata.pages.filter((page) => ["fresh", "stale"].includes(page.freshness)).map((page) => [page.file, page]));
    return findInLibrary(dir, query, { files: [...usable.keys()] }).results.map((hit) => ({
      ...hit, host: section, path: path.join(dir, hit.file), url: usable.get(hit.file)?.url, freshness: usable.get(hit.file)?.freshness
    }));
  });
  return results.sort((a, b) => b.score - a.score).slice(0, 10);
}
