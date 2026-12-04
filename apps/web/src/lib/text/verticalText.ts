/**
 * Vertical text for manga balloons (manga kit v2, 2026-12-01). Fabric only lays text out in rows, so a vertical
 * text is shown as rows built from columns: each line of the source text is a column, read top to bottom, the
 * first column on the right (Japanese order). Punctuation turns to its vertical form. Best with full-width
 * (CJK) characters; Latin letters stack one per row too, but their widths differ.
 */
const VERTICAL_FORMS: Record<string, string> = {
    '、': '︑',
    '。': '︒',
    '，': '︐',
    '：': '︓',
    '；': '︔',
    '！': '︕',
    '？': '︖',
    '…': '︙',
    '‥': '︰',
    '—': '︱',
    ー: '丨',
    '－': '︲',
    '〜': '≀',
    '（': '︵',
    '）': '︶',
    '｛': '︷',
    '｝': '︸',
    '〔': '︹',
    '〕': '︺',
    '【': '︻',
    '】': '︼',
    '《': '︽',
    '》': '︾',
    '〈': '︿',
    '〉': '﹀',
    '「': '﹁',
    '」': '﹂',
    '『': '﹃',
    '』': '﹄',
    '(': '︵',
    ')': '︶',
};

/** Fills a short column (an ideographic space: as wide as a CJK character). */
const FILL = '　';

/** The rows that show `source` vertically (characters of every column side by side, right to left). */
export function verticalLayout(source: string): string {
    const columns = source
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((line) => Array.from(line).map((ch) => VERTICAL_FORMS[ch] ?? ch));
    const rows = Math.max(0, ...columns.map((c) => c.length));
    const out: string[] = [];
    for (let i = 0; i < rows; i++) {
        out.push(
            columns
                .slice()
                .reverse()
                .map((c) => c[i] ?? FILL)
                .join(''),
        );
    }
    return out.join('\n');
}
