import { Injectable } from '@angular/core';
import { TextEditElement } from '../models/document-model';

export interface SearchOptions {
  matchCase: boolean;
  wholeWord: boolean;
}

export interface SearchMatch {
  pageIndex: number;
  elementId: string;
  /** Line within the element's text. */
  line: number;
  /** Character offset within that line. */
  start: number;
  length: number;
  /** Approximate highlight rectangle in PDF points (bottom-left origin). */
  rect: { xPt: number; yPt: number; widthPt: number; heightPt: number };
  /** A short excerpt around the match for the results list. */
  excerpt: string;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Builds the search regex; whole-word uses Unicode-aware boundaries. */
export function buildSearchRegex(query: string, opts: SearchOptions): RegExp | null {
  if (!query) return null;
  const body = escapeRegExp(query);
  const pattern = opts.wholeWord ? `(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])` : body;
  return new RegExp(pattern, opts.matchCase ? 'gu' : 'giu');
}

/** Current visible text of a block (edited text wins over the original). */
export function blockText(el: TextEditElement): string {
  return el.isEdited ? el.text ?? '' : el.originalText ?? el.text ?? '';
}

/**
 * Pure search & replace over extracted text blocks. Highlight rectangles are estimated by
 * distributing each line's width proportionally over its characters.
 */
@Injectable({ providedIn: 'root' })
export class DocumentSearchService {
  find(blocks: TextEditElement[], query: string, opts: SearchOptions): SearchMatch[] {
    const re = buildSearchRegex(query, opts);
    if (!re) return [];
    const matches: SearchMatch[] = [];
    const ordered = [...blocks].sort((a, b) => a.pageIndex - b.pageIndex || b.yPt + b.heightPt - (a.yPt + a.heightPt) || a.xPt - b.xPt);

    for (const el of ordered) {
      const lines = blockText(el).split('\n');
      const size = el.fontSizePt || 12;
      lines.forEach((lineText, li) => {
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(lineText))) {
          if (m[0].length === 0) {
            re.lastIndex++;
            continue;
          }
          const bounds = !el.isEdited && el.originalLines?.[li]
            ? el.originalLines[li]
            : {
                xPt: el.xPt,
                yPt: (el.baselineY ?? el.yPt + el.heightPt - size) - li * size * 1.2 - size * 0.25,
                widthPt: Math.max(1, el.widthPt),
                heightPt: size * 1.15
              };
          const len = Math.max(1, Array.from(lineText).length);
          const startChars = Array.from(lineText.slice(0, m.index)).length;
          const matchChars = Array.from(m[0]).length;
          matches.push({
            pageIndex: el.pageIndex,
            elementId: el.id,
            line: li,
            start: m.index,
            length: m[0].length,
            rect: {
              xPt: bounds.xPt + (bounds.widthPt * startChars) / len,
              yPt: bounds.yPt,
              widthPt: Math.max(2, (bounds.widthPt * matchChars) / len),
              heightPt: bounds.heightPt
            },
            excerpt: excerptAround(lineText, m.index, m[0].length)
          });
        }
      });
    }
    return matches;
  }

  /**
   * Returns updated copies of the blocks with replacements applied. When `only` is given, just
   * that match is replaced; otherwise every match. Untouched blocks are not returned.
   */
  replace(
    blocks: TextEditElement[],
    query: string,
    replacement: string,
    opts: SearchOptions,
    only?: SearchMatch
  ): TextEditElement[] {
    const re = buildSearchRegex(query, opts);
    if (!re) return [];
    const updated: TextEditElement[] = [];
    for (const el of blocks) {
      if (only && only.elementId !== el.id) continue;
      const lines = blockText(el).split('\n');
      let changed = false;
      const nextLines = lines.map((line, li) => {
        if (only) {
          if (li !== only.line) return line;
          const found = line.substr(only.start, only.length);
          re.lastIndex = 0;
          if (!re.test(found)) return line;
          changed = true;
          return line.slice(0, only.start) + replacement + line.slice(only.start + only.length);
        }
        const next = line.replace(re, () => replacement);
        if (next !== line) changed = true;
        return next;
      });
      if (!changed) continue;
      const text = nextLines.join('\n');
      const { html: _html, ...rest } = el;
      void _html;
      updated.push({
        ...rest,
        text,
        isEdited: true,
        // Keep rich formatting when the block had it: replace inside text nodes only.
        ...(el.html ? { html: replaceInHtml(el.html, re, replacement, only ? 1 : Infinity) } : {})
      });
    }
    return updated;
  }
}

function excerptAround(text: string, index: number, length: number): string {
  const from = Math.max(0, index - 24);
  const to = Math.min(text.length, index + length + 24);
  return (from > 0 ? '…' : '') + text.slice(from, to) + (to < text.length ? '…' : '');
}

/** Replaces matches inside HTML text nodes (formatting tags are preserved). */
function replaceInHtml(html: string, re: RegExp, replacement: string, limit: number): string {
  if (typeof DOMParser === 'undefined') return html;
  try {
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
    let remaining = limit;
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node && remaining > 0; node = walker.nextNode()) {
      const value = node.nodeValue ?? '';
      re.lastIndex = 0;
      node.nodeValue = value.replace(re, (m) => {
        if (remaining <= 0) return m;
        remaining--;
        return replacement;
      });
    }
    return doc.body.innerHTML;
  } catch {
    return html;
  }
}
