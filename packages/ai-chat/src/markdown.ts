import type { ChatSource } from "./types.js";

export type MarkdownBlock =
  | { type: "heading"; level: number; text: string }
  | { type: "code"; lang: string; code: string }
  | { type: "hr" }
  | { type: "blockquote"; lines: string[] }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "paragraph"; lines: string[] };

const HEADING_RE = /^(#{1,6})\s+(.+)$/;
const FENCE_RE = /^(`{3,}|~{3,})\s*([\w-]*)\s*$/;
const HR_RE = /^(?:\*{3,}|-{3,}|_{3,})\s*$/;
const UL_RE = /^[-*+]\s+(.+)$/;
const OL_RE = /^\d+\.\s+(.+)$/;
const TABLE_SEP_RE = /^\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?$/;
const INLINE_RE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|\*[^*\n]+\*|\[[^\]\n]+\]\([^)\s]+\)|\[\d+\])/g;

export function isSafeMarkdownHref(href: string): boolean {
  return /^(?:https?:\/\/|mailto:|\/(?!\/))/i.test(href);
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isBlockBoundary(line: string, nextLine?: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (FENCE_RE.test(trimmed) || HEADING_RE.test(trimmed) || HR_RE.test(trimmed)) return true;
  if (trimmed.startsWith(">") || UL_RE.test(trimmed) || OL_RE.test(trimmed)) return true;
  return Boolean(nextLine && trimmed.includes("|") && TABLE_SEP_RE.test(nextLine.trim()));
}

/** Parse streaming Markdown into structured blocks, tolerating unclosed code fences. */
export function parseMarkdownBlocks(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    const fence = trimmed.match(FENCE_RE);
    if (fence) {
      const marker = fence[1][0];
      const minLen = fence[1].length;
      const codeLines: string[] = [];
      i++;
      while (i < lines.length) {
        const closeLine = lines[i].trim();
        if (closeLine.startsWith(marker.repeat(minLen)) && closeLine.replaceAll(marker, "") === "") {
          i++;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push({ type: "code", lang: fence[2], code: codeLines.join("\n") });
      continue;
    }

    const heading = trimmed.match(HEADING_RE);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2].trim() });
      i++;
      continue;
    }

    if (HR_RE.test(trimmed)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    if (trimmed.includes("|") && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1].trim())) {
      const headers = splitTableRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push({ type: "blockquote", lines: quoteLines });
      continue;
    }

    const ulMatch = trimmed.match(UL_RE);
    const olMatch = trimmed.match(OL_RE);
    if (ulMatch || olMatch) {
      const ordered = Boolean(olMatch);
      const pattern = ordered ? OL_RE : UL_RE;
      const items: string[] = [];
      while (i < lines.length) {
        const match = lines[i].trim().match(pattern);
        if (!match) break;
        items.push(match[1]);
        i++;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    const paraLines: string[] = [raw];
    i++;
    while (i < lines.length && !isBlockBoundary(lines[i], lines[i + 1])) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push({ type: "paragraph", lines: paraLines });
  }

  return blocks;
}

function appendInlineNodes(doc: Document, parent: Node, text: string, sources?: ChatSource[]): void {
  const parts = text.split(INLINE_RE);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      const code = doc.createElement("code");
      code.textContent = part.slice(1, -1);
      parent.appendChild(code);
      continue;
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      const strong = doc.createElement("strong");
      appendInlineNodes(doc, strong, part.slice(2, -2), sources);
      parent.appendChild(strong);
      continue;
    }
    if (part.startsWith("~~") && part.endsWith("~~") && part.length > 4) {
      const del = doc.createElement("del");
      appendInlineNodes(doc, del, part.slice(2, -2), sources);
      parent.appendChild(del);
      continue;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      const em = doc.createElement("em");
      appendInlineNodes(doc, em, part.slice(1, -1), sources);
      parent.appendChild(em);
      continue;
    }
    if (part.startsWith("[") && part.endsWith(")")) {
      const linkMatch = part.match(/^\[([^\]\n]+)\]\(([^)\s]+)\)$/);
      if (linkMatch && isSafeMarkdownHref(linkMatch[2])) {
        const a = doc.createElement("a");
        a.href = linkMatch[2];
        a.textContent = linkMatch[1];
        if (/^https?:\/\//i.test(linkMatch[2])) {
          a.target = "_blank";
          a.rel = "noopener noreferrer";
        }
        parent.appendChild(a);
        continue;
      }
    }
    if (part.startsWith("[") && part.endsWith("]") && sources && sources.length > 0) {
      const citeMatch = part.match(/^\[(\d+)\]$/);
      if (citeMatch) {
        const num = Number(citeMatch[1]);
        const src = num >= 1 ? sources[num - 1] : undefined;
        if (src?.href && isSafeMarkdownHref(src.href)) {
          const a = doc.createElement("a");
          a.className = "md-cite";
          a.href = src.href;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.title = src.name || src.title || src.href;
          a.textContent = String(num);
          parent.appendChild(a);
          continue;
        }
      }
    }
    parent.appendChild(doc.createTextNode(part));
  }
}

function appendLines(doc: Document, parent: Node, lines: string[], sources?: ChatSource[]): void {
  lines.forEach((line, idx) => {
    if (idx > 0) parent.appendChild(doc.createElement("br"));
    appendInlineNodes(doc, parent, line, sources);
  });
}

function renderBlockNode(doc: Document, block: MarkdownBlock, copyLabel: string, sources?: ChatSource[]): Node {
  switch (block.type) {
    case "heading": {
      const el = doc.createElement(block.level <= 2 ? "h3" : "h4");
      appendInlineNodes(doc, el, block.text, sources);
      return el;
    }
    case "code": {
      const wrap = doc.createElement("div");
      wrap.className = "md-code";
      const bar = doc.createElement("div");
      bar.className = "md-code-bar";
      const label = doc.createElement("span");
      label.className = "md-code-lang";
      label.textContent = block.lang || "code";
      const copyBtn = doc.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "md-code-copy";
      copyBtn.textContent = copyLabel;
      copyBtn.addEventListener("click", () => {
        if (typeof navigator !== "undefined" && navigator.clipboard) {
          void navigator.clipboard.writeText(block.code).then(() => {
            const prev = copyBtn.textContent;
            copyBtn.textContent = "✓";
            setTimeout(() => {
              copyBtn.textContent = prev;
            }, 1400);
          }).catch(() => {});
        }
      });
      bar.append(label, copyBtn);
      wrap.appendChild(bar);
      const pre = doc.createElement("pre");
      const code = doc.createElement("code");
      code.textContent = block.code;
      pre.appendChild(code);
      wrap.appendChild(pre);
      return wrap;
    }
    case "hr":
      return doc.createElement("hr");
    case "blockquote": {
      const bq = doc.createElement("blockquote");
      appendLines(doc, bq, block.lines, sources);
      return bq;
    }
    case "list": {
      const list = doc.createElement(block.ordered ? "ol" : "ul");
      for (const item of block.items) {
        const li = doc.createElement("li");
        appendInlineNodes(doc, li, item, sources);
        list.appendChild(li);
      }
      return list;
    }
    case "table": {
      const wrap = doc.createElement("div");
      wrap.className = "md-table";
      const table = doc.createElement("table");
      const thead = doc.createElement("thead");
      const headRow = doc.createElement("tr");
      for (const h of block.headers) {
        const th = doc.createElement("th");
        appendInlineNodes(doc, th, h, sources);
        headRow.appendChild(th);
      }
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = doc.createElement("tbody");
      for (const row of block.rows) {
        const tr = doc.createElement("tr");
        block.headers.forEach((_, idx) => {
          const td = doc.createElement("td");
          appendInlineNodes(doc, td, row[idx] ?? "", sources);
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      wrap.appendChild(table);
      return wrap;
    }
    case "paragraph": {
      const p = doc.createElement("p");
      appendLines(doc, p, block.lines, sources);
      return p;
    }
  }
}

/** Render streaming Markdown into safe DOM nodes (no innerHTML). */
export function renderMarkdownToFragment(
  doc: Document,
  source: string,
  streaming = false,
  copyLabel = "Copy",
  sources?: ChatSource[],
): DocumentFragment {
  const frag = doc.createDocumentFragment();
  const blocks = parseMarkdownBlocks(source);
  for (const block of blocks) {
    frag.appendChild(renderBlockNode(doc, block, copyLabel, sources));
  }
  if (streaming) {
    const caret = doc.createElement("span");
    caret.className = "caret";
    caret.setAttribute("aria-hidden", "true");
    frag.appendChild(caret);
  }
  return frag;
}
