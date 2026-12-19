import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { imageSize, sniffImage } from "../runtime/lib/images.mjs";
import { lintPage } from "./listing-template.mjs";
import { openPlayground } from "./preview.mjs";

const refs = fileURLToPath(new URL("../../references/", import.meta.url));
const htmlText = (value) => String(value || "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function listingCaptures(preview) {
  return (preview?.layout || [])
    .filter((item) => !item.findings?.some((finding) => finding.severity !== "warning") && item.cleanCapture && fs.existsSync(item.cleanCapture)
      && !/invalid|error|empty-validation|mixed|cancel|failure/i.test(item.state))
    .map((item) => ({ file: item.cleanCapture, panel: item.panel, state: item.state, screen: item.screen }));
}

function selectedShots(draft, captures) {
  if (Array.isArray(draft.shots) && draft.shots.length) {
    if (draft.shots.length > 3) throw new Error("The Express template uses cover, feature, and workflow shots. Supply up to three.");
    return draft.shots;
  }
  const seen = new Set();
  const usable = captures.filter((item) => {
    const key = item.panel + "|" + item.state;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 3);
  return usable.map((item, index) => ({
    kicker: draft.name,
    headline: index === 0 ? draft.name : item.state.replaceAll("-", " "),
    sentence: draft.summary,
    captures: index === 0 ? usable.slice(0, 2).map(({ file }) => file)
      : index === 1 ? [item.file] : usable.map(({ file }) => file)
  }));
}

function dataImage(filename) {
  const data = fs.readFileSync(filename);
  const image = sniffImage(data);
  if (!["png", "jpg"].includes(image?.ext) || !imageSize(data)) throw new Error("Use a real PNG or JPG panel capture.");
  return `data:${image.type};base64,${data.toString("base64")}`;
}

export async function renderMarketplace({ folder, draft, captures, checkout, chromium }) {
  const shots = selectedShots(draft, captures);
  if (!shots.length) throw new Error("No clean panel captures were found in the current browser walkthrough.");
  const allowed = new Set(captures.map((item) => item.file));
  const template = fs.readFileSync(path.join(refs, "listing-shot.html"), "utf8");
  const css = fs.readFileSync(path.join(refs, "listing-shot.css"), "utf8");
  const revision = fs.mkdtempSync(path.join(folder, "shots-"));
  fs.writeFileSync(path.join(revision, "listing-shot.css"), css);
  const final = path.join(revision, "final");
  fs.mkdirSync(final);
  const { browser, context } = await openPlayground(checkout, chromium);
  try {
    const page = await context.newPage();
    const results = [];
    for (const [index, shot] of shots.entries()) {
      if (!shot.headline?.trim() || !shot.kicker?.trim() || !shot.captures?.length) {
        throw new Error("Each screenshot needs a real headline, a kicker, and one or more verified captures.");
      }
      if (!shot.captures.every((file) => allowed.has(file))) throw new Error("Screenshot selections must come from the current walkthrough.");
      const proposed = ["cover", "feature", "path"][index];
      const needed = { cover: 2, feature: 1, path: 3 }[proposed];
      const kind = shot.captures.length >= needed ? proposed : "feature";
      const slots = { cover: ["back", "front"], feature: ["front"], path: ["front", "mid", "third"] }[kind];
      const images = new Map(slots.map((slot, slotIndex) => [slot, shot.captures[slotIndex]]));
      const stem = ["01-cover", "02-feature", "03-path"][index];
      const html = template.replace('data-shot="cover"', `data-shot="${kind}"`)
        .replace(/<img class="float float-star"[^>]*\/>/, "")
        .replace("Short phrase from the UI", () => htmlText(shot.kicker))
        .replace("Real count or feature", () => htmlText(shot.headline))
        .replace("One sentence already written in the add-on.", () => htmlText(shot.sentence))
        .replace(/<div class="pills">[\s\S]*?<\/div>/, () => `<div class="pills">${(shot.pills || []).slice(0, 3).map((p) => `<span>${htmlText(p)}</span>`).join("")}</div>`)
        .replace(/<div class="card (\w+)"><img src="[^"]+" alt="" \/><\/div>/g, (markup, slot) => {
          if (!images.has(slot)) return "";
          const local = `${stem}-${slot}.png`;
          const source = images.get(slot);
          const size = imageSize(fs.readFileSync(source));
          if (!size) throw new Error("Capture dimensions could not be read.");
          const limits = { cover: [540, 820], feature: [800, 920], path: [355, 720] }[kind];
          const width = Math.min(limits[0], Math.floor(limits[1] * size.width / size.height));
          fs.copyFileSync(source, path.join(revision, local));
          return markup.replace(/src="[^"]+"/, () => 'src="' + local + '" width="' + width + '"');

        });
      const problems = lintPage({ html, css, templateCss: css, dir: revision });
      if (problems.length) throw new Error(problems.join(" "));
      fs.writeFileSync(path.join(revision, stem + ".html"), html);
      await page.setViewportSize({ width: 1920, height: 1280 });
      await page.setContent(html.replace(/<link[^>]*listing-shot.css[^>]*>/, "")
        .replace(/src="([^"]+)"/g, (_, file) => `src="${dataImage(path.join(revision, file))}"`));
      await page.addStyleTag({ content: css });
      await page.evaluate(async () => {
        await Promise.all([...document.images].map((image) => image.decode()));
        for (const item of document.querySelectorAll(".copy, .card")) {
          const rect = item.getBoundingClientRect();
          if (rect.width && (rect.top < 75 || rect.bottom > 1205 || rect.left < 0 || rect.right > 1920)) {
            throw new Error("Listing content falls outside the safe crop. Shorten the copy or select narrower panel captures.");
          }
        }
      });
      const raw = await page.screenshot({ animations: "disabled" });
      await page.setViewportSize({ width: 1360, height: 800 });
      await page.setContent(`<!doctype html><style>body{margin:0;overflow:hidden} img{display:block;width:1360px;height:auto;position:absolute;top:50%;transform:translateY(-50%)}</style><img src="data:image/png;base64,${raw.toString("base64")}">`);
      await page.evaluate(() => document.images[0].decode());
      const file = path.join(final, stem + ".png");
      const result = await page.screenshot({ path: file, animations: "disabled" });
      const size = imageSize(result);
      if (size?.width !== 1360 || size?.height !== 800 || result.length >= 5_000_000) {
        throw new Error(`${stem} is outside Adobe’s screenshot dimensions or file size limit.`);
      }
      results.push(file);
    }
    return results;
  } finally {
    await browser.close();
  }
}
