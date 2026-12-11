/** A single line break; blank lines (two or more) separate paragraphs and stay. */
const SOFT_TEXT_BREAK = /(?<!\n)\n(?!\n)/g;
const SOFT_HTML_BREAK = /(?<!<br\s*\/?>)<br\s*\/?>(?!<br)/gi;

/** Joins the typeset lines of a paragraph. A line ending in a hyphen joins without a space. */
export function unwrapText(text: string): string {
  return text.replace(SOFT_TEXT_BREAK, (_, at: number) => (text[at - 1] === '-' ? '' : ' '));
}

export function unwrapHtml(html: string): string {
  return html.replace(SOFT_HTML_BREAK, (_, at: number) =>
    // Look past closing tags for the last visible character.
    /-(<\/[a-z]+>)*$/i.test(html.slice(0, at)) ? '' : ' '
  );
}
