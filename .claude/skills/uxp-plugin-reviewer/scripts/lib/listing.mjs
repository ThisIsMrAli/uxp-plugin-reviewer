import fs from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { imageSize, sniffImage } from "../runtime/lib/images.mjs";

// Screenshots must contain image data. A plausible PNG or JPEG header alone is insufficient.
function completeImage(bytes, format) {
  if (format === "jpg") {
    return bytes.includes(Buffer.from([0xff, 0xda]), 3) && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9;
  }
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return false;
  if (bytes.readUInt32BE(8) !== 13 || bytes.toString("ascii", 12, 16) !== "IHDR") return false;
  const chunks = [];
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const kind = bytes.toString("ascii", offset + 4, offset + 8);
    const end = offset + 12 + length;
    if (end > bytes.length) return false;
    if (kind === "IDAT") chunks.push(bytes.subarray(offset + 8, end - 4));
    if (kind === "IEND") return length === 0 && chunks.length > 0
      && inflateSync(Buffer.concat(chunks), { maxOutputLength: 12 * 1024 * 1024 }).length > 0;
    offset = end;
  }
  return false;
}

export function inspectListing(draft, root) {
  const issues = [];
  const marketplaceFields = {
    name: 45, summary: 30, description: 5000, supportEmail: 1000
  };
  for (const [field, maximum] of Object.entries(marketplaceFields)) {
    const value = draft[field];
    if (typeof value !== "string" || !value.trim()) issues.push(`Missing ${field}.`);
    else if (Array.from(value).length > maximum) issues.push(`${field} exceeds ${maximum} characters.`);
  }
  const categories = ["Collaboration", "Tools & Automation", "Usability & Testing", "Publish & Handoff", "Design Assets"];
  if (!Array.isArray(draft.categories) || !draft.categories.length) issues.push("Choose the Marketplace categories.");
  else if (draft.categories.some((category) => !categories.includes(category))) issues.push("Use the categories published in Adobe’s UXP listing guide.");
  if (!["Free", "Perpetual", "Subscription"].includes(draft.purchaseMethod)) {
    issues.push("Confirm the purchase method in Developer Distribution.");
  }
  if (draft.euAvailability === true && draft.traderInfoComplete !== true) issues.push("Complete the EU trader information in the publisher profile.");
  if (draft.restrictedAccess === true) issues.push("Provide Adobe reviewer access in the portal for restricted features.");
  if (draft.supportEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(draft.supportEmail)) issues.push("Verify the support email address.");
  const tags = Array.isArray(draft.keywords) ? draft.keywords.join(", ") : draft.keywords;
  if (typeof tags === "string" && Array.from(tags).length > 300) issues.push("Tags exceed 300 characters.");
  const languages = Array.isArray(draft.languages) ? draft.languages.filter((item) => typeof item === "string" && item.trim()) : [];
  if (!languages.length) issues.push("List the supported languages for this version.");
  if (Array.from(languages.join(", ")).length > 1000) issues.push("Supported languages exceed 1000 characters.");
  for (const key of ["helpUrl", "privacyUrl", "termsUrl"]) {
    if (!draft[key]) continue;
    if (typeof draft[key] === "string" && Array.from(draft[key]).length > 1000) issues.push(`${key} exceeds 1000 characters.`);
    try {
      if (!["http:", "https:"].includes(new URL(draft[key]).protocol)) throw new Error();
    } catch {
      issues.push(`${key} must be a public HTTP(S) URL.`);
    }
  }
  if (Array.from(typeof draft.reviewerInstructions === "string" ? draft.reviewerInstructions : "").length > 1000) issues.push("Reviewer instructions exceed 1000 characters.");
  for (const field of ["releaseNotes", "reviewerInstructions"]) {
    const value = draft[field];
    if (typeof value !== "string" || !value.trim()) issues.push(`Draft ${field} for the version submission.`);
    else if (field === "releaseNotes" && Array.from(value).length > 1000) issues.push("Release notes exceed 1000 characters.");
  }

  function checkImage(file, width, height, maxBytes, label) {
    if (typeof file !== "string" || !file) {
      issues.push(`Provide ${label}.`);
      return null;
    }
    const full = path.resolve(root, file);
    try {
      if (!/\.(?:jpe?g|png)$/i.test(full)) throw new Error("use a JPG or PNG file");
      if (fs.statSync(full).size >= maxBytes) throw new Error(`use a file smaller than ${maxBytes} bytes`);
      const bytes = fs.readFileSync(full);
      const format = sniffImage(bytes);
      if (format?.ext !== (/\.png$/i.test(full) ? "png" : "jpg")) throw new Error("file contents must match the extension");
      const size = imageSize(bytes);
      if (size?.width !== width || size?.height !== height) throw new Error(`expected ${width}×${height} pixels`);
      if (!completeImage(bytes, format.ext)) throw new Error("the image is truncated or missing image data");
      return full;
    } catch (error) {
      issues.push(`${label} (${path.basename(file)}): ${error.message}.`);
      return null;
    }
  }

  if (typeof draft.firstPublisherProfile !== "boolean") issues.push("Confirm whether a Developer Distribution publisher profile already exists.");
  if (draft.firstPublisherProfile || draft.publisherLogo) checkImage(draft.publisherLogo, 250, 250, 2_000_000, "250×250 publisher logo");
  if (draft.firstPublisherProfile) {
    for (const field of ["name", "website", "description"]) {
      if (!draft.publisher?.[field]) issues.push(`Complete the publisher profile ${field}.`);
    }
  }
  if (Array.isArray(draft.videos)) {
    if (draft.videos.length > 5) issues.push("Supply at most five optional YouTube or Vimeo videos.");
    for (const video of draft.videos) {
      let valid = false;
      try {
        const url = new URL(video.url);
        valid = url.protocol === "https:" && /^(?:www\.|player\.)?(?:youtube\.com|youtu\.be|vimeo\.com)$/i.test(url.hostname);
      } catch { /* handled below */ }
      if (!valid || Array.from(video?.caption || "").length > 255) issues.push("Use a YouTube or Vimeo URL with a caption of at most 255 characters.");
    }
  }
  for (const size of [48, 96, 192]) checkImage(draft.icons?.[size], size, size, 1_000_000, `${size}px listing icon`);
  const shots = Array.isArray(draft.screenshots) ? draft.screenshots : [];
  if (!shots.length || shots.length > 5) issues.push("Provide one to five Marketplace screenshots.");
  const screenshots = shots.slice(0, 5).map((file, index) =>
    checkImage(file, 1360, 800, 5_000_000, `Screenshot ${index + 1}`)).filter(Boolean);
  return { issues, screenshots };
}

export async function renderListingShot({ input, caption, checkout, chromium, out }) {
  const { openPlayground } = await import("./preview.mjs");
  if (fs.statSync(input).size > 16 * 1024 * 1024) throw new Error("Use a capture smaller than 16 MiB.");
  const bytes = fs.readFileSync(input);
  const format = sniffImage(bytes);
  if (!["png", "jpg"].includes(format?.ext) || !imageSize(bytes) || !completeImage(bytes, format.ext)) throw new Error("Use a genuine PNG or JPEG capture.");
  if (caption && (typeof caption !== "string" || caption.length > 100)) throw new Error("Keep the optional caption under 100 characters.");
  const { browser, context } = await openPlayground(checkout, chromium);
  try {
    const page = await context.newPage();
    await page.setViewportSize({ width: 1360, height: 800 });
    await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Listing screenshot</title>
      <style>
        * { box-sizing: border-box }
        body { margin: 0; height: 100vh; padding: 36px 44px; color: #f4f5f8; background: #20232c; font: 600 28px system-ui, sans-serif }
        figure { margin: 0; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px }
        figcaption { text-align: center }
        img { display: block; width: min(100%, 1200px); min-height: 0; flex: 1; object-fit: contain }
      </style>
      <figure><img alt=""><figcaption hidden></figcaption></figure>
    `);
    await page.evaluate(async ({ image, caption }) => {
      const element = document.querySelector("img");
      element.src = image;
      if (caption) {
        const label = document.querySelector("figcaption");
        label.textContent = caption;
        label.hidden = false;
      }
      await element.decode();
    }, { image: `data:${format.type};base64,${bytes.toString("base64")}`, caption });
    const folder = fs.mkdtempSync(path.join(out, "listing-shot-"));
    const screenshot = path.join(folder, "marketplace.png");
    await page.screenshot({ path: screenshot, animations: "disabled" });
    return screenshot;
  } finally {
    await browser.close();
  }
}
