import { createHash } from "node:crypto";

// Express Add-on Review's bounded discovery and replay, through UXP Playground.
// Only buttons with navigation labels and tabs are suitable for a default walk.
const opens = /^(?:settings|options|preferences|help|about|menu|more|details|guide|learn more|next|get started|continue|(?:open|show|view) (?:settings|options|preferences|help|menu|details|preview|dialog))$/i;
const risky = /\b(delete|remove|reset|clear|erase|discard|unlink|disconnect|revoke|uninstall|sign ?out|log ?out|buy|purchase|checkout|import|export|save|upload|download)\b/i;

async function screen(frame) {
  return frame.locator("body").evaluate((body) => {
    const buttons = Array.from(body.querySelectorAll("button,sp-button,sp-action-button,[role=button],[role=tab],sp-tab"));
    const items = [];
    for (const [index, item] of buttons.entries()) {
      if (item.closest("[disabled],[aria-disabled=true],[hidden],[inert],[aria-hidden=true]")) continue;
      if (item.getBoundingClientRect().width <= 1 || item.getBoundingClientRect().height <= 1) continue;
      if (getComputedStyle(item).visibility !== "visible" || item.getAttribute("type") === "submit" || item.form) continue;
      const label = (item.getAttribute("aria-label") || item.getAttribute("label") || item.innerText || "").trim().replace(/\s+/g, " ");
      if (!label) continue;
      items.push({ index, id: item.id, label, tab: item.matches("[role=tab],sp-tab"), selected: item.getAttribute("aria-selected") === "true" });
    }
    return { signature: JSON.stringify([body.innerText.slice(0, 1800), items.map(({ label, selected }) => [label, selected])]), items };
  });
}

const safe = (item) => !item.selected && !risky.test(item.label) && (item.tab || opens.test(item.label));
const selector = "button,sp-button,sp-action-button,[role=button],[role=tab],sp-tab";

export async function walkPanel({ frame, capture, reset }) {
  const initial = await screen(frame);
  const seen = new Set([initial.signature]);
  const queue = initial.items.filter(safe).map((item) => [item]);
  let attempted = 0;
  let captured = 0;
  while (queue.length && attempted < 6) {
    const trail = queue.shift();
    if (attempted++) await reset();
    let reached = true;
    for (const step of trail) {
      const current = await screen(frame);
      const match = current.items.find((item) => (step.id ? item.id === step.id : item.index === step.index) && item.label === step.label);
      if (!match || !safe(match)) {
        reached = false;
        break;
      }
      try {
        await frame.locator(selector).nth(match.index).click({ timeout: 800 });
      } catch {
        reached = false;
        break;
      }
    }
    if (!reached) continue;
    const state = await screen(frame);
    if (seen.has(state.signature)) continue;
    seen.add(state.signature);
    const route = trail.map((item) => [item.id || item.index, item.label]);
    const name = trail.at(-1).label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 35) || "control";
    const key = createHash("sha256").update(JSON.stringify(route)).digest("hex").slice(0, 8);
    await capture(`walk-${name}-${key}`);
    captured += 1;
    if (trail.length < 2) {
      for (const item of state.items.filter(safe)) {
        if (!trail.some((step) => step.index === item.index && step.label === item.label)) queue.push([...trail, item]);
      }
    }
  }
  return { attempted, captured, remaining: queue.length };
}
