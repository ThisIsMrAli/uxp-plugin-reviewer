import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const skillRoot = path.resolve(here, "../../..");
export const assetsDir = path.join(skillRoot, "assets", "session-dashboard");

function homeBase() {
  if (!process.env.SKILL_TEST_HOME && process.env.NODE_TEST_CONTEXT) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skill-home-"));
    process.env.SKILL_TEST_HOME = dir;
    process.on("exit", () => fs.rmSync(dir, { recursive: true, force: true }));
  }
  if (process.env.SKILL_TEST_HOME) return process.env.SKILL_TEST_HOME;
  return process.env.HOME || os.homedir();
}

const storageErrors = new Set(["EACCES", "EPERM", "EROFS", "ENOTDIR", "ENOSPC", "EEXIST"]);

function homes() {
  if (process.env.UXP_REVIEW_HOME) return [path.resolve(process.env.UXP_REVIEW_HOME)];
  const identity = process.getuid?.() ?? os.userInfo().username.replace(/[^a-z0-9_-]/gi, "-");
  return [
    path.join(homeBase(), process.env.SKILL_HOME_NAME || ".uxp-plugin-reviewer"),
    path.join(os.tmpdir(), `uxp-plugin-reviewer-${identity}`)
  ];
}

function inWritableHome(work) {
  const candidates = homes();
  const failures = [];
  for (const [index, home] of candidates.entries()) {
    try {
      fs.mkdirSync(home, { recursive: true, mode: 0o700 });
      if (index > 0) {
        const stat = fs.lstatSync(home);
        if (!stat.isDirectory() || (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) {
          throw Object.assign(new Error("Temporary storage must be a private directory owned by the current user."), { code: "EACCES" });
        }
      }
      return work(home);
    } catch (error) {
      if (!storageErrors.has(error.code)) throw error;
      failures.push(`${home} (${error.code})`);
    }
  }
  throw new Error(`Could not write review storage at ${failures.join(" or ")}. Set UXP_REVIEW_HOME to a writable location.`);
}

export function createReviewFolder(name) {
  return inWritableHome((home) => {
    const root = path.join(home, "sessions");
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    const label = name.replace(/[^a-z0-9]+/gi, "-").slice(0, 44) || "uxp";
    return fs.mkdtempSync(path.join(root, `${label}-`));
  });
}

/** The shared cache is optional. A failure to write it must not prevent a review. */
export function libraryHomes() {
  return homes().map((home) => path.join(home, "library"));
}

export function writableLibraryHome() {
  try {
    return inWritableHome((home) => {
      const library = path.join(home, "library");
      fs.mkdirSync(library, { recursive: true, mode: 0o700 });
      fs.rmdirSync(fs.mkdtempSync(path.join(library, ".probe-")));
      return library;
    });
  } catch {
    return null;
  }
}

export function rememberOut(out) {
  return inWritableHome((home) => {
    const pointer = path.join(home, "current.json");
    const temporary = `${pointer}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify({ out, at: new Date().toISOString() })}\n`, { mode: 0o600 });
    fs.renameSync(temporary, pointer);
  });
}

export function rememberedOut() {
  const sessions = [];
  for (const home of homes()) {
    try {
      const saved = JSON.parse(fs.readFileSync(path.join(home, "current.json"), "utf8"));
      if (typeof saved.out === "string" && path.isAbsolute(saved.out) && fs.existsSync(path.join(saved.out, "session.json"))) {
        sessions.push(saved);
      }
    } catch {
      // The folder may be inaccessible in this workspace, or may not have a review yet.
    }
  }
  return sessions.sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0))[0]?.out || null;
}

/** `--out`, then SKILL_OUT, then the folder the last start wrote. */
export function resolveOut(explicit) {
  if (explicit) return path.resolve(explicit);
  if (process.env.SKILL_OUT) return path.resolve(process.env.SKILL_OUT);
  const last = rememberedOut();
  if (last) return last;
  throw new Error("No session folder. Run the reviewer start command first, or pass --out.");
}

export function reviewBin() {
  const cli = path.join(skillRoot, "scripts", "skill.mjs");
  return "node '" + cli.replaceAll("'", "'\\''") + "'";
}

export function sessionBin() {
  return process.env.SKILL_SESSION_BIN || `${reviewBin()} session`;
}

export function dashboardBin() {
  return process.env.SKILL_DASHBOARD_BIN || `${reviewBin()} dashboard`;
}
