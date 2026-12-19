import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkEntryDocument, reviewSource } from "./source-review.mjs";

export const urls = {
  manifest: "https://developer.adobe.com/uxp/guides/explanation/concepts/manifest/",
  button: "https://developer.adobe.com/uxp/uxp-api/reference-js/global-members/html-elements/html-button-element/",
  package: "https://developer.adobe.com/uxp/guides/how-to/distribution/package/",
  review: "https://developer.adobe.com/uxp/guides/how-to/distribution/review-guidelines/",
  listing: "https://developer.adobe.com/uxp/guides/how-to/distribution/listing/",
  branding: "https://developer.adobe.com/developer-distribution/creative-cloud/docs/guides/branding-guidelines",
  submissionOverview: "https://developer.adobe.com/developer-distribution/creative-cloud/docs/guides/submission/overview",
  submissionReview: "https://developer.adobe.com/developer-distribution/creative-cloud/docs/guides/submission/what-review",
  premiereListing: "https://developer.adobe.com/premiere/uxp/plugins/distribution/listing/",
  install: "https://developer.adobe.com/uxp/guides/how-to/distribution/install/",
  distribution: "https://developer.adobe.com/uxp/guides/how-to/distribution/overview/"
};

const isObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const nonEmpty = (value) => typeof value === "string" && Boolean(value.trim());
const existsFile = (file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
const compare = (a, b) => a.localeCompare(b);
const targetVersion = /^\d+(?:\.\d+){1,3}$/;

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

export function projectManifest(project) {
  const candidates = ["dist/manifest.json", "build/manifest.json", "manifest.json"].map((file) => path.join(project, file)).filter(existsFile);
  const builds = candidates.filter((file) => path.dirname(file) !== project);
  if (builds.length > 1) throw new Error("Both dist and build contain manifests. Select the shipping one with --manifest.");
  return builds[0] || candidates[0] || null;
}

export function readProject(project, explicitManifest) {
  const manifestPath = explicitManifest || projectManifest(project);
  if (!manifestPath) return { manifestPath: null, manifest: null };
  try {
    return { manifestPath, manifest: readJson(manifestPath) };
  } catch (error) {
    return { manifestPath, manifest: null, error: error.message };
  }
}

function relativeAsset(value) {
  return nonEmpty(value) && !value.includes("\\") && !value.includes(":")
    && value.split("/").every((segment) => segment && segment !== "." && segment !== "..");
}

function bundleHas(root, value) {
  // Compare actual segment names so case differences are visible on macOS and Windows.
  let dir = root;
  for (const segment of value.split("/")) {
    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return false;
    const member = fs.readdirSync(dir, { withFileTypes: true }).find((item) => item.name === segment);
    if (!member || member.isSymbolicLink()) return false;
    dir = path.join(dir, segment);
  }
  return existsFile(dir);
}

function checkManifest(manifest, { add, has, expectedId, marketplace }) {
  if (!isObject(manifest)) {
    add("manifest-object", "error", "The manifest must be a JSON object.");
    return;
  }
  const { manifestVersion, id, name, version, host, entrypoints, main } = manifest;
  const missing = Object.entries({ id, name, version, main }).filter(([, value]) => !nonEmpty(value)).map(([key]) => key);
  if (missing.length) add("manifest-fields", "error", `Missing or empty manifest fields: ${missing.join(", ")}.`);
  if (manifestVersion == null) add("manifest-version", "error", "Declare the manifest schema version.");
  else if (String(manifestVersion) !== "5") add("manifest-version", "warning", "Verify this manifest schema against each target host and distribution channel.");
  if (marketplace && typeof name === "string" && /[^\x20-\x7e]/.test(name)) {
    add("marketplace-manifest-name", "warning", "Adobe's Marketplace guide specifies an ASCII manifest name. Verify the current naming criteria before submission.", "review");
  }
  if (expectedId && id !== expectedId) add("distribution-id", "error", "The manifest ID differs from the expected ID supplied for this release.");

  const checkAsset = (key, value) => {
    // UXP examples also use ./ for paths within the bundle.
    const file = typeof value === "string" ? value.replace(/^\.\//, "") : value;
    if (!relativeAsset(file)) add("asset-path", "error", `${key} must point to a relative file inside the plugin bundle.`);
    else if (!has(file)) add("asset-missing", "error", `${key} references a missing file or case mismatch: ${file}.`);
  };
  const missingIconVariants = new Set();
  const checkIcon = (key, icon) => {
    const file = typeof icon?.path === "string" ? icon.path.replace(/^\.\//, "") : icon?.path;
    if (!relativeAsset(file)) return checkAsset(key, file);
    const extension = path.posix.extname(file);
    const stem = extension ? file.slice(0, -extension.length) : file;
    const suffix = stem.match(/@(\d+(?:\.\d+)?)x$/);
    const base = suffix ? stem.slice(0, -suffix[0].length) : stem;
    const declared = Array.isArray(icon.scale) && icon.scale.length ? icon.scale : [suffix ? Number(suffix[1]) : 1];
    const scales = [...new Set(declared.filter((size) => typeof size === "number" && Number.isFinite(size) && size > 0))];
    if (scales.length !== new Set(declared).size) add("icon-scale", "error", key + " declares an invalid scale.");
    for (const scale of scales) {
      const variant = suffix && Number(suffix[1]) === scale ? file : base + "@" + scale + "x" + extension;
      const unscaled = base + extension;
      const identity = JSON.stringify([key, variant]);
      if ((scale !== 1 || !has(unscaled)) && !has(variant) && !missingIconVariants.has(identity)) {
        missingIconVariants.add(identity);
        add("asset-missing", "error", key + " has no file for " + scale + "× scale: " + variant + ".");
      }
    }
  };
  if (nonEmpty(main)) checkAsset("main", main);

  const hosts = Array.isArray(host) ? host : [host];
  if (!hosts.length || hosts.some((item) => !isObject(item) || !nonEmpty(item.app) || !nonEmpty(item.minVersion))) {
    add("host-definition", "error", "Each target host needs an app and a minimum version.");
  }
  for (const item of hosts.filter(isObject)) {
    for (const key of ["minVersion", "maxVersion"]) {
      if (item[key] != null && (!nonEmpty(item[key]) || !targetVersion.test(item[key]))) {
        add("host-version", "warning", `${item.app || "Host"} ${key} needs verification against the app and portal format.`);
      }
    }
  }

  if (!Array.isArray(entrypoints) || !entrypoints.length) add("entrypoints", "error", "Declare at least one panel or command entrypoint.");
  const entryIds = new Set();
  for (const entry of Array.isArray(entrypoints) ? entrypoints : []) {
    if (!isObject(entry) || !nonEmpty(entry.id) || !nonEmpty(entry.type)) {
      add("entrypoint-shape", "error", "Each entrypoint needs an ID and a type.");
      continue;
    }
    if (entryIds.has(entry.id)) add("entrypoint-duplicate", "error", `Duplicate entrypoint ID: ${entry.id}.`);
    entryIds.add(entry.id);
    if (!["panel", "command"].includes(entry.type)) add("entrypoint-type", "warning", `Verify the ${entry.type} entrypoint type against the target host docs.`);
    for (const icon of Array.isArray(entry.icons) ? entry.icons : []) checkIcon(`Icon for ${entry.id}`, icon);
  }
  for (const icon of Array.isArray(manifest.icons) ? manifest.icons : []) checkIcon("Plugin icon", icon);
  if (manifest.requiredPermissions && !isObject(manifest.requiredPermissions)) add("permissions-shape", "error", "requiredPermissions must be a JSON object.");
  if (manifest.requiredPermissions?.network?.domains === "all") add("network-scope", "warning", "The manifest allows network access to all domains. Verify that the plugin needs it.");
  if (manifest.requiredPermissions?.localFileSystem === "fullAccess") add("file-scope", "warning", "The manifest requests full filesystem access. Check whether a picker or plugin storage is sufficient.");
}

export function readCcx(file, extractTo, expectedSha) {
  const script = fileURLToPath(new URL("./inspect-ccx.py", import.meta.url));
  const result = spawnSync("python3", [script, file, ...(extractTo ? [extractTo, expectedSha] : [])], { encoding: "utf8", timeout: 30_000, maxBuffer: 16 * 1024 * 1024 });
  if (result.error) return { error: result.error.message };
  try {
    return JSON.parse(result.stdout);
  } catch {
    return { error: "CCX inventory could not be read. Use Python 3.11+ and verify the package with Adobe's packaging tool." };
  }
}

function hostMap(manifest) {
  return (Array.isArray(manifest?.host) ? manifest.host : [manifest?.host]).filter(isObject)
    .map(({ app, minVersion, maxVersion }) => JSON.stringify([app, minVersion, maxVersion])).sort(compare);
}

function entryMap(manifest) {
  return (Array.isArray(manifest?.entrypoints) ? manifest.entrypoints : []).filter(isObject)
    .map(({ id, type }) => JSON.stringify([id, type])).sort(compare);
}

export function scanPlugin(config) {
  const findings = [];
  const skipped = [];
  const check = (file, source) => (id, severity, message, evidence = source) => findings.push({ id, severity, file, message, source: { kind: "review-check", url: urls[evidence] } });
  const { project, expectedId, ccx } = config;
  const marketplace = config.channel === "marketplace";
  const { manifest, manifestPath, error } = project ? readProject(project, config.manifest) : {};
  if (project) {
    const relative = manifestPath ? path.relative(project, manifestPath) : "manifest.json";
    const add = check(relative, "manifest");
    if (!manifestPath) add("missing-manifest", "error", "No built or root manifest found. Build the plugin or specify --manifest.");
    else if (error) add("manifest-json", "error", `Cannot read the manifest: ${error}`);
    else {
      const root = path.dirname(manifestPath);
      const has = (file) => bundleHas(root, file);
      checkManifest(manifest, { add, has, expectedId, marketplace });
      const main = manifest?.main?.replace?.(/^\.\//, "");
      if (relativeAsset(main) && /\.html?$/i.test(main) && has(main) && fs.statSync(path.join(root, main)).size <= 1024 * 1024) {
        checkEntryDocument(main, fs.readFileSync(path.join(root, main), "utf8"), has, add);
      }
      const source = reviewSource(project, manifest, urls);
      findings.push(...source.findings);
      if (source.omitted) skipped.push(`${source.omitted} source files exceeded the sampling limits. Inspect the relevant files manually.`);
    }
  }

  let archive;
  if (ccx) {
    archive = readCcx(ccx);
    const add = check(path.basename(ccx), "package");
    if (archive.error) add("ccx-inspection", "error", `CCX inspection could not complete: ${archive.error}`);
    else {
      for (const issue of archive.issues) add("ccx-structure", "error", issue);
      if (archive.manifest != null || !archive.issues.length) {
        const files = new Set(archive.files);
        const has = (file) => files.has(file);
        checkManifest(archive.manifest, { add, has, expectedId, marketplace });
        checkEntryDocument(archive.manifest?.main, archive.mainHtml, has, add);
        if (Array.isArray(archive.manifest?.host)) add("ccx-single-host", "error", "The shipping CCX must declare a single host object.");
      }
      if (isObject(manifest) && isObject(archive.manifest)) {
        for (const field of ["id", "version", "main", "manifestVersion"]) {
          if (String(manifest[field]) !== String(archive.manifest[field])) add("ccx-build-mismatch", "error", `CCX and selected build differ in ${field}.`);
        }
        if (String(hostMap(manifest)) !== String(hostMap(archive.manifest))) {
          add("ccx-host-coverage", "warning", "The CCX and selected build declare different host targets or version ranges. UDT can package only the first host in an array. Check the release package for each target.");
        }
        const root = path.dirname(manifestPath);
        const related = [];
        for (const [asset, hash] of Object.entries(archive.runtimeHashes || {})) {
          if (!relativeAsset(asset) || !bundleHas(root, asset)) continue;
          const file = path.join(root, asset);
          if (fs.statSync(file).size > 16 * 1024 * 1024) continue;
          const workspace = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
          if (hash !== workspace) related.push(asset);
        }
        if (related.length) add("ccx-build-payload-mismatch", "warning",
          "The CCX and selected build contain different bytes for " + related.slice(0, 6).join(", ") +
          ". Confirm the package is from the intended source revision or rebuild it.");
        if (String(entryMap(manifest)) !== String(entryMap(archive.manifest))) {
          add("ccx-entrypoint-mismatch", "error", "CCX and selected build declare different entrypoints.");
        }
      }
      if (archive.manifest?.addon || archive.files.some((file) => file.endsWith(".uxpaddon"))) {
        if (config.channel === "marketplace") {
          for (const target of ["mac/arm64", "mac/x64", "win/x64"]) {
            if (!archive.files.some((file) => file.startsWith(target + "/") && file.endsWith(".uxpaddon"))) {
              add("ccx-hybrid-architecture", "error", `No hybrid binary was found under ${target}/.`);
            }
          }
        }
        skipped.push("Verify hybrid binaries, signing and notarization on the supported systems. Inspect Marketplace architecture coverage against Adobe's packaging guide.");
      }
    }
  } else {
    skipped.push("No release CCX supplied. Inspect the actual artifact and install it through the intended distribution channel.");
  }
  if (!project) skipped.push("Project source checks require the corresponding project folder.");
  if (!expectedId && config.channel === "marketplace") skipped.push("Compare the shipped plugin ID with the Developer Distribution listing.");
  if (ccx && !archive?.error) skipped.push("Archive inventory and runtime asset hashes cover static package evidence. Host-only behavior remains outside the browser review.");
  return { findings, skipped, manifest: isObject(manifest) ? manifest : archive?.manifest, releaseManifest: archive?.manifest, manifestPath, ccx: ccx ? { path: ccx, sha256: archive?.sha256 } : null };
}
