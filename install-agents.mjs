import fs from "node:fs";
import { parseArgs } from "node:util";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const canonical = path.join(repo, ".claude/skills/uxp-plugin-reviewer");
const skillName = "uxp-plugin-reviewer";

const projectAgents = [
  ".cursor/skills",
  ".agents/skills",
  ".windsurf/skills",
  ".codex/skills",
  ".gemini/skills",
  ".continue/skills",
  ".opencode/skills",
  ".qoder/skills",
  ".codebuddy/skills",
  ".factory/skills",
  ".kilocode/skills",
  ".trae/skills",
  ".antigravity/skills",
  ".kiro/skills",
  ".roo/skills",
  ".warp/skills",
  ".augment/skills",
  ".github/skills",
  ".amazonq/skills",
  ".kimi-code/skills",
  ".zcode/skills"
];

const globalAgents = [
  ".claude/skills",
  ".cursor/skills",
  ".agents/skills",
  ".codex/skills",
  ".gemini/skills",
  ".windsurf/skills",
  ".continue/skills",
  ".factory/skills",
  ".kiro/skills",
  ".kimi-code/skills",
  ".zcode/skills"
];

function linkSkill(parent, target, useRelative) {
  const dest = path.join(parent, skillName);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  let current = null;
  try {
    current = fs.lstatSync(dest);
  } catch {
    current = null;
  }
  if (current?.isSymbolicLink()) fs.unlinkSync(dest);
  else if (current) throw new Error(`${dest} already exists and is not a symlink.`);
  fs.symlinkSync(useRelative ? path.relative(fs.realpathSync(parent), target) : target, dest);
}

if (!fs.existsSync(path.join(canonical, "SKILL.md"))) {
  process.stderr.write(`Canonical skill is missing: ${canonical}\n`);
  process.exit(1);
}

const { values } = parseArgs({ options: {
  global: { type: "boolean" },
  project: { type: "string" },
  agent: { type: "string" },
  help: { type: "boolean" }
} });
const targets = { claude: ".claude/skills", codex: ".agents/skills", cursor: ".cursor/skills", gemini: ".gemini/skills" };
if (values.help) {
  console.log("node install-agents.mjs [--global | --project PATH] [--agent claude|codex|cursor|gemini]");
  process.exit(0);
}
if (values.global && values.project !== undefined) throw new Error("Choose --global or --project PATH.");
if (values.agent !== undefined && !Object.hasOwn(targets, values.agent)) throw new Error("Unknown agent. Run with --help.");
const root = values.global ? os.homedir() : path.resolve(values.project ?? repo);
if (values.project === "" || !fs.statSync(root).isDirectory()) throw new Error("Choose an existing project directory.");
const folders = values.agent ? [targets[values.agent]] : values.global ? globalAgents : [".claude/skills", ...projectAgents];
for (const folder of folders) {
  const parent = path.join(root, folder);
  if (path.join(parent, skillName) === canonical) continue;
  linkSkill(parent, canonical, !values.global);
  console.log("Linked", path.join(parent, skillName));
}
