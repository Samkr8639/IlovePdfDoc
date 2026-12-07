import { describe, expect, it } from 'vitest';
import { escapeHtmlText, sanitizeRichTextHtml, unwrapAnchorTags } from './rich-text-sanitizer';

describe('rich-text-sanitizer (edit-pdf XSS prevention)', () => {
  it('escapes HTML special characters in plain text', () => {
    expect(escapeHtmlText('<img src=x onerror="alert(1)"> & \'test\'')).toBe(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;test&#39;'
    );
  });

  it('strips script/img/svg/event handlers and javascript: links while preserving safe formatting', () => {
    const dirty =
      '<b>Bold</b> <i>Italic</i> ' +
      '<script>alert(1)</script>' +
      '<img src=x onerror=alert(1)>' +
      '<svg onload="alert(2)"><circle /></svg>' +
      '<a href="javascript:alert(3)" onclick="alert(4)">Click</a> ' +
      '<a href="https://example.com" style="color: #0F766E; background-image: url(javascript:alert(5))">SafeLink</a>';

    const clean = sanitizeRichTextHtml(dirty);
    expect(clean).toContain('<b>Bold</b>');
    expect(clean).toContain('<i>Italic</i>');
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('<img');
    expect(clean).not.toContain('<svg');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('onload');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('href="https://example.com"');
    expect(clean).toContain('color: #0F766E');
    expect(clean).not.toContain('background-image');
  });

  it('unwraps anchor tags cleanly without fragile regex artifacts or XSS survival', () => {
    const html = '<a href="https://example.com" data-x="1>2"><b>Click</b></a><script>alert(1)</script>';
    const unwrapped = unwrapAnchorTags(html);
    expect(unwrapped).toContain('<b>Click</b>');
    expect(unwrapped).not.toContain('<a');
    expect(unwrapped).not.toContain('<script');
  });
});
