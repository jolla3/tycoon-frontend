// Presentation-safe text for exported names and free-text columns. Exports
// must never contain HTML markup (or entity-encoded markup) from legacy or
// imported records; values are decoded, tags removed and whitespace collapsed
// without changing the underlying API data.

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  copy: '©',
  reg: '®',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (match, body: string) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const codePoint = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (!Number.isFinite(codePoint) || codePoint < 0 || codePoint > 0x10ffff) return match;
      // Keep control characters out of exported cells.
      if (codePoint < 0x20 && codePoint !== 0x09 && codePoint !== 0x0a && codePoint !== 0x0d) return '';
      try {
        return String.fromCodePoint(codePoint);
      } catch {
        return match;
      }
    }
    const replacement = NAMED_ENTITIES[body.toLowerCase()];
    return replacement === undefined ? match : replacement;
  });
}

function stripMarkup(text: string): string {
  // Remove script/style blocks including their contents, then any remaining tags.
  const withoutBlocks = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  return withoutBlocks.replace(/<\/?[a-z][^>]*>/gi, '');
}

/** Return plain text with HTML markup removed; null/undefined remain blank. */
export function exportText(value: string | null | undefined): string | null | undefined {
  if (value == null) return value;
  let text = String(value);
  // Decode and strip twice so entity-encoded tags (&lt;b&gt;) cannot survive.
  for (let i = 0; i < 2; i += 1) {
    text = stripMarkup(decodeEntities(text));
  }
  text = decodeEntities(text);
  // Strip any leftover angle-bracket tag-like fragment after decoding.
  if (/<[^>]+>/.test(text)) text = text.replace(/<[^>]+>/g, '');
  return text.replace(/[\t\r\n ]+/g, ' ').trim();
}
