export default {
  id: "uxp-plugin-reviewer",
  title: "UXP Plugin Reviewer",
  homeDirName: ".uxp-plugin-reviewer",
  steps: [
    { id: "prepare", label: "Plugin" },
    { id: "docs", label: "Adobe guidance", command: "node scripts/skill.mjs docs", say: "Download Adobe’s shared and target-host docs. If the download cannot reach Adobe, use references/marketplace.md for the web fallback." },
    { id: "check", label: "Source and package", command: "node scripts/skill.mjs check", say: "Scan the build and release package, then evaluate the source and any rejection reasons." },
    { id: "preview", label: "Panel walkthrough", command: "node scripts/skill.mjs preview", say: "Walk the built panel in UXP Playground. Use a project-specific interaction script and track coverage." },
    { id: "fix", label: "Fix and verify", say: "Batch the findings by requested scope, complete approved edits, and verify the affected checks." },
    { id: "design", label: "Design review", optional: true },
    { id: "polish", label: "Small UI polish", optional: true },
    { id: "listing", label: "Listing and handoff", say: "Review the intended listing or independent distribution handoff, then record remaining manual checks." },
    { id: "done", label: "Wrap up" }
  ],
  askSteps: {
    fixes: "fix", design: "design", polish: "polish", listing: "listing", "listing-review": "listing", "shots-review": "listing"
  },
  prepare({ input, name }) {
    return { name, path: input };
  }
};
