import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function read(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

// UXP Assistant saves the starter snapshot at creation. Snapshots from later editing sessions can contain product code.
export function starterBaseline(project, explicit) {
  if (explicit) {
    const file = fs.realpathSync(explicit);
    const files = read(file);
    if (!files || Array.isArray(files) || !Object.values(files).some((entry) => /^[a-f0-9]{64}$/.test(entry?.sha))) {
      throw new Error("Supply an original UXP Assistant baseline.json.");
    }
    return { file, files };
  }
  const sessions = path.join(process.env.UXP_ASSISTANT_HOME || path.join(os.homedir(), ".uxp-assistant"), "sessions");
  if (!fs.existsSync(sessions)) return null;
  const matches = [];
  for (const entry of fs.readdirSync(sessions, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const folder = path.join(sessions, entry.name);
    const report = read(path.join(folder, "report.json"));
    if (report?.projectPath !== project && report?.addonPath !== project) continue;
    if (read(path.join(folder, "plan.json"))?.kind !== "empty") continue;
    const file = path.join(folder, "baseline.json");
    const files = read(file);
    const created = read(path.join(folder, "session.json"))?.startedAt;
    if (created && files && !Array.isArray(files) && Object.values(files).some((item) => /^[a-f0-9]{64}$/.test(item?.sha))) {
      matches.push({ file, files, created });
    }
  }
  return matches.sort((a, b) => a.created.localeCompare(b.created))[0] || null;
}
