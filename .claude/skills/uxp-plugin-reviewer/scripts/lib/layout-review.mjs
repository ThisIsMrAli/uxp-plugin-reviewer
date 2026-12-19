import { createHash } from "node:crypto";
import { addShot, mutate, readMerged } from "../runtime/lib/session.mjs";

export async function measurePanel(frame) {
  return frame.locator("html").evaluate((root) => {
    const viewport = { width: root.clientWidth, height: root.clientHeight };
    const findings = [];
    const interactive = "button,input:not([type=hidden]),select,textarea,a[href],[role=button],[role=tab],[role=checkbox],sp-button,sp-action-button,sp-picker,sp-textfield,sp-textarea,sp-checkbox,sp-switch,sp-slider";
    const dialog = [...document.querySelectorAll('dialog[open],[role="dialog"][aria-modal="true"],[role="alertdialog"],.pg-host-alert,[aria-modal="true"]')]
      .reverse().find(isVisible);
    const selector = (element) => {
      if (element.id) return "#" + CSS.escape(element.id);
      const parent = element.parentElement;
      const same = parent ? [...parent.children].filter((child) => child.localName === element.localName) : [];
      const part = element.localName + (same.length > 1 ? ":nth-of-type(" + (same.indexOf(element) + 1) + ")" : "");
      return parent && parent !== document.body ? selector(parent) + " > " + part : part;
    };
    const label = (element) => (element.getAttribute("aria-label") || element.getAttribute("label") ||
      element.getAttribute("alt") || element.innerText || element.getAttribute("placeholder") || selector(element))
      .trim().replace(/\s+/g, " ").slice(0, 65);
    const add = (code, element, message, rect = element.getBoundingClientRect(), severity = "error") => {
      if (findings.filter((item) => item.severity === severity).length >= 12) return;
      findings.push({ code, severity, selector: selector(element), message, rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height } });
    };

    function isVisible(element) {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 1 && rect.height > 1 && style.display !== "none" && style.visibility === "visible"
        && Number(style.opacity) !== 0 && !element.closest("[hidden],[inert],[aria-hidden=true]");
    }

    const scrolling = document.scrollingElement || root;
    const extra = scrolling.scrollWidth - viewport.width;
    if (!dialog && extra > 4) {
      const candidates = [...document.body.querySelectorAll("*")].filter((element) =>
        element instanceof HTMLElement && isVisible(element) && element.getBoundingClientRect().right > viewport.width + 4 &&
        !element.parentElement?.closest("svg") && ![...parents(element)].some((parent) =>
          parent !== scrolling && ["auto", "scroll", "hidden", "clip"].includes(getComputedStyle(parent).overflowX)));
      const edge = candidates.at(-1) || document.body;
      add("horizontal-overflow", edge, `Panel content extends ${Math.round(extra)} px past its right edge and requires sideways scrolling.`);
    }

    const scope = dialog || document.body;
    // Match the Express review's empty panel and dialog exit checks on the UXP surface.
    if (!dialog && !scope.innerText.trim() && ![...scope.querySelectorAll(`${interactive},img,svg,canvas,video`)].some(isVisible)) {
      add("panel-blank", scope, "The panel shows no visible text, controls, or media.");
    }
    for (const closed of scope.querySelectorAll("dialog:not([open])")) {
      const box = closed.getBoundingClientRect();
      const inViewport = box.right > 0 && box.left < viewport.width && box.bottom > 0 && box.top < viewport.height;
      if (inViewport && isVisible(closed)) add("closed-dialog-visible", closed,
        "A closed dialog is visible before it is opened. Check CSS display rules and whether it covers underlying controls.");
    }
    if (dialog) {
      const box = dialog.getBoundingClientRect();
      const style = getComputedStyle(dialog);
      const exceedsWidth = box.width - viewport.width > 4 && !["auto", "scroll"].includes(style.overflowX);
      const exceedsHeight = box.height - viewport.height > 4 && !["auto", "scroll"].includes(style.overflowY);
      if (exceedsWidth || exceedsHeight) add("oversize-dialog", dialog, `“${label(dialog)}” is larger than the panel and its outer container does not scroll.`);
      const exits = [...dialog.querySelectorAll(interactive)].filter((control) =>
        isVisible(control) && !control.matches("[disabled],[aria-disabled=true]") &&
        /^(?:close|dismiss|cancel|back|done|ok|no thanks|don['’]t|do not|decline|×|✕|x)(?:\b|$)/i.test(label(control)));
      if (!exits.length) add("dialog-no-exit", dialog, "The dialog has no visible close, cancel, back, or confirmation control. Check whether a keyboard or host-native exit is available.");
      for (const exit of exits) {
        if (!/^(?:close|dismiss|×|✕|x)$/i.test(label(exit))) continue;
        const bounds = exit.getBoundingClientRect();
        if (bounds.top + bounds.height / 2 > box.top + box.height / 2) {
          add("dialog-close-misplaced", exit, "The dialog's close control is in the lower half. Check its placement against the panel's dialog pattern.");
        }
      }
    }
    for (const image of scope?.querySelectorAll("img[src]") || []) {
      if (image.getAttribute("src")?.trim() && isVisible(image) && image.complete && image.naturalWidth === 0) add("broken-image", image, `Image “${label(image)}” failed to load.`);
    }
    for (const text of scope?.querySelectorAll("label,sp-heading,sp-detail,sp-body,button,[role=button]") || []) {
      if (!isVisible(text) || !(text.innerText || text.textContent || "").trim()) continue;
      const style = getComputedStyle(text);
      const cutsX = ["hidden", "clip"].includes(style.overflowX) && text.scrollWidth > text.clientWidth + 4;
      const cutsY = ["hidden", "clip"].includes(style.overflowY) && text.scrollHeight > text.clientHeight + 4;
      if ((cutsX || cutsY) && style.textOverflow !== "ellipsis") add("clipped-text", text, `The text “${label(text)}” extends beyond its container and is cut off.`, text.getBoundingClientRect(), "warning");
    }

    for (const control of scope?.querySelectorAll(interactive) || []) {
      if (!isVisible(control) || control.parentElement?.closest(interactive)) continue;
      const rect = control.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > viewport.height || rect.right < 0 || rect.left > viewport.width) continue;
      const name = label(control);
      let clipped = false;
      let scrollsX = false, scrollsY = false;
      for (const parent of parents(control)) {
        const style = getComputedStyle(parent);
        const bounds = parent.getBoundingClientRect();
        const left = bounds.left + parent.clientLeft, top = bounds.top + parent.clientTop;
        const cutsX = !scrollsX && ["hidden", "clip"].includes(style.overflowX)
          && (rect.left < left - 4 || rect.right > left + parent.clientWidth + 4);
        const cutsY = !scrollsY && ["hidden", "clip"].includes(style.overflowY)
          && (rect.top < top - 4 || rect.bottom > top + parent.clientHeight + 4);
        if (cutsX || cutsY) {
          add("clipped-control", control, `“${name}” is clipped by ${selector(parent)}.`);
          clipped = true;
          break;
        }
        scrollsX ||= ["auto", "scroll"].includes(style.overflowX) && parent.scrollWidth > parent.clientWidth;
        scrollsY ||= ["auto", "scroll"].includes(style.overflowY) && parent.scrollHeight > parent.clientHeight;
      }
      if (clipped || control.matches("[disabled],[aria-disabled=true]") || getComputedStyle(control).pointerEvents === "none") continue;
      const points = [0.25, 0.5, 0.75]
        .map((fraction) => [rect.left + rect.width * fraction, rect.top + rect.height / 2])
        .filter(([x, y]) => x > 0 && x < viewport.width && y > 0 && y < viewport.height);
      const covers = points.map(([x, y]) => document.elementFromPoint(x, y)).filter(Boolean);
      const targets = covers.filter((top) => top === control || control.contains(top) || top.contains(control));
      if (covers.length >= 2 && !targets.length && covers.every((top) => top === covers[0] || covers[0].contains(top))) {
        const cover = covers[0];
        if ((isVisible(cover) || Number(getComputedStyle(cover).opacity) === 0) && ![...parents(control)].some((parent) => {
          const style = getComputedStyle(parent);
          return ["auto", "scroll"].includes(style.overflowX) || ["auto", "scroll"].includes(style.overflowY);
        })) add("covered-control", control, `“${name}” is covered by ${selector(cover)} at multiple points.`);
      }
    }

    const inside = (box) => box.left >= 0 && box.top >= 0 && box.right <= viewport.width && box.bottom <= viewport.height;
    const controls = [...scope.querySelectorAll(interactive)].filter((element) => isVisible(element) &&
      !element.parentElement?.closest(interactive) && !element.matches("[disabled],[aria-disabled=true]"))
      .map((element) => ({ element, box: element.getBoundingClientRect() })).filter(({ box }) => inside(box));
    for (const { element, box } of controls) {
      if (box.width >= 24 && box.height >= 24) continue;
      const center = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
      const crowded = controls.some(({ element: neighbor, box: bounds }) => neighbor !== element &&
        Math.hypot(Math.max(bounds.left - center[0], center[0] - bounds.right, 0),
          Math.max(bounds.top - center[1], center[1] - bounds.bottom, 0)) < 12);
      if (crowded) add("small-target", element, "This control is smaller than 24 by 24 CSS pixels and is close to another target.", box, "warning");
    }

    function solidColor(value) {
      const match = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(value);
      if (!match) return null;
      return { channels: match.slice(1, 4).map(Number), alpha: match[4] === undefined ? 1 : Number(match[4]) };
    }

    function luminance(color) {
      const channels = color.channels.map((item) => item / 255).map((item) =>
        item <= 0.04045 ? item / 12.92 : ((item + 0.055) / 1.055) ** 2.4);
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    }

    function backgroundFor(node) {
      for (const element of [node, ...parents(node)]) {
        const style = getComputedStyle(element);
        const color = solidColor(style.backgroundColor);
        if (style.backgroundImage !== "none" || style.opacity !== "1" || !color) return null;
        if (color.alpha === 1) return color;
        if (color.alpha > 0) return null;
      }
      return null;
    }

    for (const element of scope.querySelectorAll("p,label,span,button,a,sp-label,sp-body,sp-detail,sp-heading,sp-button")) {
      if (!isVisible(element) || ![...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())) continue;
      if (element.closest("[disabled],[aria-disabled=true]")) continue;
      const box = element.getBoundingClientRect();
      if (!inside(box)) continue;
      const style = getComputedStyle(element);
      const size = parseFloat(style.fontSize);
      if (size < 11) add("small-type", element, "Visible text is under 11 CSS pixels. Check readability at this panel size.", box, "warning");
      const foreground = solidColor(style.color);
      const background = backgroundFor(element);
      if (foreground?.alpha !== 1 || !background) continue;
      const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      const ratio = (values[0] + 0.05) / (values[1] + 0.05);
      const required = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
      if (ratio < required) add("low-contrast", element, "Visible text contrasts at " + ratio.toFixed(2) +
        ":1 against its solid background. Review this theme.", box, "warning");
    }

    function* parents(element) {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) yield parent;
    }
    return findings;
  });
}

export async function showMarks(frame, findings) {
  await frame.locator("html").evaluate((root, items) => {
    const layer = document.createElement("div");
    layer.dataset.uxpReviewMarks = "";
    layer.setAttribute("popover", "manual");
    layer.style.cssText = "all:initial;position:fixed;inset:0;width:100vw;height:100vh;margin:0;padding:0;border:0;background:none;pointer-events:none;z-index:2147483647;overflow:hidden";
    items.forEach(({ rect, severity }, index) => {
      const box = document.createElement("span");
      const left = Math.min(Math.max(2, rect.x), root.clientWidth - 13);
      const top = Math.min(Math.max(2, rect.y), root.clientHeight - 13);
      const width = Math.max(10, Math.min(rect.width + rect.x - left, root.clientWidth - left - 2));
      const height = Math.max(10, Math.min(rect.height + rect.y - top, root.clientHeight - top - 2));
      const color = severity === "warning" ? "#9b5600" : "#d70029";
      box.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px;border:2px solid ${color};box-sizing:border-box;`;
      const number = document.createElement("b");
      number.textContent = String(index + 1);
      const badgeTop = top >= 20 ? -19 : Math.min(height - 2, root.clientHeight - top - 20);
      number.style.cssText = "position:absolute;left:-2px;top:" + badgeTop + "px;width:18px;height:18px;background:" + color + ";color:white;text-align:center;font:700 12px/18px system-ui";
      box.append(number);
      layer.append(box);
    });
    root.append(layer);
    layer.showPopover();
  }, findings);
}

export async function hideMarks(frame) {
  await frame.locator("html").evaluate(() => document.querySelector("[data-uxp-review-marks]")?.remove());
}

export function syncLayoutReview(out, scans) {
  const prior = readMerged(out)?.previewMeasured || [];
  const seen = new Map(scans.map((scan) => [scan.scope, scan]));
  const current = new Map();
  for (const scan of scans) {
    if (!scan.findings.length) continue;
    const shot = addShot(out, { file: scan.capture, label: scan.screen, kind: "review", auto: true }).shot.file;
    scan.findings.forEach((finding, index) => {
      const key = [scan.panel, scan.state, finding.code, finding.selector].join("\0");
      const id = `ui-${createHash("sha256").update(key).digest("hex").slice(0, 14)}`;
      const item = current.get(id) || { id, panel: scan.panel, screen: scan.state, code: finding.code, severity: finding.severity || "error", origin: finding.origin || "measurement", selector: finding.selector, status: "open", occurrences: [] };
      item.occurrences.push({ scope: scan.scope, screen: scan.screen, message: finding.message, shot, number: index + 1 });
      current.set(id, item);
    });
  }
  const verificationShots = new Map();
  const combined = prior.map((item) => {
    const matched = current.get(item.id);
    current.delete(item.id);
    if (item.status === "fixed" && !matched) return item;
    const occurrences = [...(matched?.occurrences || []), ...item.occurrences.filter((hit) => !seen.has(hit.scope))];
    if (occurrences.length) return { ...item, status: item.status === "deferred" ? "deferred" : "open", severity: matched?.severity || item.severity, occurrences, verification: null };
    const verification = seen.get(item.occurrences[0].scope);
    let evidence = null;
    if (verification?.cleanCapture) {
      if (!verificationShots.has(verification.scope)) {
        verificationShots.set(verification.scope, addShot(out, { file: verification.cleanCapture, label: verification.screen, kind: "review", auto: true }).shot.file);
      }
      evidence = { screen: verification.screen, shot: verificationShots.get(verification.scope) };
    }
    return { ...item, status: "fixed", verification: evidence };
  }).concat([...current.values()]);
  return mutate(out, (session) => { session.previewMeasured = combined; }).previewMeasured;
}
