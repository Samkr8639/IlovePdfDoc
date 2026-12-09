const ALLOWED_TAGS = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'br',
  'div',
  'p',
  'span',
  'font',
  'a'
]);

const DROP_ENTIRE_SUBTREE_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'noscript',
  'template',
  'img',
  'video',
  'audio',
  'source',
  'picture',
  'link',
  'meta',
  'base',
  'form',
  'input',
  'button',
  'textarea',
  'select'
]);

const ALLOWED_STYLE_PROPS = new Set([
  'color',
  'background-color',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-decoration-line',
  'font-family',
  'font-size',
  'text-align'
]);

const SAFE_LINK_SCHEME_RE = /^(?:https?:\/\/|mailto:|tel:)/i;

/** Escapes plain text for safe insertion into HTML text or double-quoted attributes. */
export function escapeHtmlText(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeInlineStyle(rawStyle: string): string {
  const safeRules: string[] = [];
  for (const decl of rawStyle.split(';')) {
    const colon = decl.indexOf(':');
    if (colon <= 0) continue;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop)) continue;
    if (!val || /(?:url\s*\(|expression\s*\(|@import|javascript:|vbscript:|-moz-binding|[<>\\])/i.test(val)) {
      continue;
    }
    safeRules.push(`${prop}: ${val}`);
  }
  return safeRules.join('; ');
}

function serializeSafeNode(node: Node, out: string[]): void {
  if (node.nodeType === 3) {
    out.push(escapeHtmlText(node.textContent || ''));
    return;
  }
  if (node.nodeType !== 1) return;

  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (DROP_ENTIRE_SUBTREE_TAGS.has(tag)) {
    return;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    for (let i = 0; i < el.childNodes.length; i++) {
      serializeSafeNode(el.childNodes[i], out);
    }
    return;
  }

  if (tag === 'br') {
    out.push('<br>');
    return;
  }

  const attrs: string[] = [];
  if (tag === 'a') {
    const rawHref = (el.getAttribute('href') || '').trim();
    if (SAFE_LINK_SCHEME_RE.test(rawHref)) {
      attrs.push(`href="${escapeHtmlText(rawHref)}"`);
      attrs.push('target="_blank"');
      attrs.push('rel="noopener noreferrer"');
    }
  }

  const styleAttr = el.getAttribute('style');
  if (styleAttr) {
    const cleanStyle = sanitizeInlineStyle(styleAttr);
    if (cleanStyle) {
      attrs.push(`style="${escapeHtmlText(cleanStyle)}"`);
    }
  }

  if (tag === 'font') {
    const color = (el.getAttribute('color') || '').trim();
    if (/^(?:#[0-9a-fA-F]{3,8}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)|[a-zA-Z]{1,20})$/.test(color)) {
      attrs.push(`color="${escapeHtmlText(color)}"`);
    }
  }

  const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
  out.push(`<${tag}${attrStr}>`);
  for (let i = 0; i < el.childNodes.length; i++) {
    serializeSafeNode(el.childNodes[i], out);
  }
  out.push(`</${tag}>`);
}

/**
 * Sanitizes rich-text HTML strictly against DOM XSS while preserving safe formatting
 * tags (`b`, `i`, `u`, `s`, `span`, `div`, `p`, `br`, safe `a` links, and color/font CSS).
 */
export function sanitizeRichTextHtml(rawHtml: string): string {
  if (!rawHtml) return '';

  if (typeof document === 'undefined') {
    return escapeHtmlText(rawHtml);
  }

  const tpl = document.createElement('template');
  tpl.innerHTML = rawHtml;
  const out: string[] = [];
  const root = tpl.content;
  for (let i = 0; i < root.childNodes.length; i++) {
    serializeSafeNode(root.childNodes[i], out);
  }
  return out.join('');
}

/**
 * Unwraps all `<a>` tags cleanly using DOM parsing and returns sanitized rich HTML.
 */
export function unwrapAnchorTags(rawHtml: string): string {
  if (!rawHtml) return '';
  if (typeof document === 'undefined') {
    return escapeHtmlText(rawHtml);
  }

  const tpl = document.createElement('template');
  tpl.innerHTML = sanitizeRichTextHtml(rawHtml);
  const anchors = Array.from(tpl.content.querySelectorAll('a'));
  for (const a of anchors) {
    const parent = a.parentNode;
    if (!parent) continue;
    while (a.firstChild) {
      parent.insertBefore(a.firstChild, a);
    }
    parent.removeChild(a);
  }
  const wrapper = document.createElement('div');
  wrapper.appendChild(tpl.content);
  return sanitizeRichTextHtml(wrapper.innerHTML);
}

/**
 * Normalizes a user-entered link URL, auto-prepending `https://` for bare domains
 * while rejecting unsafe schemes (javascript:, data:, vbscript:, etc.).
 */
export function normalizeSafeLinkUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  if (/^(https?:\/\/|mailto:|tel:)/i.test(trimmed)) {
    if (/^https?:\/\/$/i.test(trimmed)) return null;
    return trimmed;
  }

  // Reject any explicit non-allowlisted scheme (e.g. javascript:, data:, file:)
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return null;
  }

  return `https://${trimmed}`;
}
