// src/lib/export/xlsx.ts
//
// Dependency-free OOXML (.xlsx) writer. Produces a genuine Excel workbook:
// stored-method ZIP container, typed worksheets with titles, scope/period
// metadata, styled header rows, frozen headers, auto-filters, column widths,
// numeric/currency/date/percent cell styles, totals rows and honest empty
// sheets. All values are supplied by the caller exactly as returned by the
// backend; nothing is recalculated here.
//
// Spreadsheet-formula injection protection: string values that begin with a
// spreadsheet formula trigger (= + - @) or a control tab/CR are written as
// text with a leading apostrophe in both XLSX inline strings and CSV output.
// XLSX cells are written as inline strings (never <f> formulas), so exported
// data can never become executable formulas.

export type XlsxCellType =
  | 'text'
  | 'number'
  | 'integer'
  | 'currency'
  | 'date'
  | 'datetime'
  | 'percent';

export type XlsxRawValue = string | number | boolean | Date | null | undefined;

export interface XlsxColumn<T> {
  header: string;
  /** Column width in Excel character units (default 18). */
  width?: number;
  /** Cell style for data cells in this column (default 'text'). */
  type?: XlsxCellType;
  value: (row: T) => XlsxRawValue;
}

export interface XlsxTotalsCell {
  /** Zero-based column index. */
  column: number;
  value: XlsxRawValue;
  type?: XlsxCellType;
}

export interface XlsxTotalsRow {
  label: string;
  cells: XlsxTotalsCell[];
}

export interface XlsxSheet<T = unknown> {
  /** Worksheet tab name; sanitized and truncated to Excel's 31-char limit. */
  name: string;
  title: string;
  subtitle?: string;
  /** Period / estate scope / source provenance line displayed above the table. */
  scope?: string;
  columns: Array<XlsxColumn<T>>;
  rows: T[];
  totals?: XlsxTotalsRow[];
  notes?: string[];
  emptyMessage?: string;
}

/** Prevent spreadsheet applications from treating text as a formula. */
export function sanitizeSpreadsheetText(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) return `'${value}`;
  return value;
}

function escapeXml(value: string): string {
  // Strip XML 1.0-invalid control characters except tab/LF/CR.
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  let base = String(raw || 'Sheet')
    .replace(/[\[\]:*?/\\]/g, ' ')
    .replace(/^'+|'+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) base = 'Sheet';
  base = base.slice(0, 31);
  let name = base;
  let suffix = 2;
  while (used.has(name.toLowerCase())) {
    const tag = ` (${suffix})`;
    name = `${base.slice(0, 31 - tag.length)}${tag}`;
    suffix += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

const MS_PER_DAY = 86_400_000;
/** Excel 1900 date system epoch offset (1900-01-01 is serial 1, including the fake leap day). */
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);

function excelSerialFromDate(date: Date): number {
  return date.getTime() / MS_PER_DAY + 25569 - (EXCEL_EPOCH_MS - Date.UTC(1899, 11, 30)) / MS_PER_DAY;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value);
  }
  if (typeof value === 'string' && value.trim()) {
    const raw = value.trim();
    // Date-only strings are calendar dates in Nairobi business time; represent
    // them as UTC midnight so Excel does not shift the displayed day.
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (dateOnly) {
      return new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])));
    }
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function excelSerial(value: unknown, dateOnly: boolean): number | null {
  if (typeof value === 'string') {
    const raw = value.trim();
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (dateOnlyMatch) {
      const d = new Date(Date.UTC(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]) - 1, Number(dateOnlyMatch[3])));
      return d.getTime() / MS_PER_DAY + 25569;
    }
  }
  if (typeof value === 'string' && dateOnly) {
    const d = toDate(value);
    if (!d) return null;
    return d.getTime() / MS_PER_DAY + 25569;
  }
  const d = toDate(value);
  if (!d) return null;
  if (dateOnly) return Math.floor(d.getTime() / MS_PER_DAY) + 25569;
  return d.getTime() / MS_PER_DAY + 25569;
}

const STYLE = {
  default: 0,
  title: 1,
  subtitle: 2,
  scope: 3,
  header: 4,
  text: 5,
  textWrap: 6,
  integer: 7,
  currency: 8,
  date: 9,
  datetime: 10,
  percent: 11,
  boldText: 12,
  totalLabel: 13,
  totalInteger: 14,
  totalCurrency: 15,
  totalPercent: 16,
  centeredText: 17,
  totalText: 18,
  number: 19,
} as const;

const DATA_STYLE: Record<XlsxCellType, number> = {
  text: STYLE.text,
  number: STYLE.number,
  integer: STYLE.integer,
  currency: STYLE.currency,
  date: STYLE.date,
  datetime: STYLE.datetime,
  percent: STYLE.percent,
};

function textCell(ref: string, style: number, value: string): string {
  const safe = sanitizeSpreadsheetText(value);
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(safe)}</t></is></c>`;
}

function emptyCell(ref: string, style: number): string {
  return `<c r="${ref}" s="${style}"/>`;
}

function cellXml(
  ref: string,
  raw: XlsxRawValue,
  type: XlsxCellType,
  styleOverride?: number
): string {
  if (raw === null || raw === undefined) return emptyCell(ref, styleOverride ?? DATA_STYLE[type]);
  if (typeof raw === 'boolean') {
    return `<c r="${ref}" s="${styleOverride ?? DATA_STYLE[type]}" t="b"><v>${raw ? 1 : 0}</v></c>`;
  }
  if (type === 'currency' || type === 'integer' || type === 'number' || type === 'percent') {
    const numeric = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(numeric)) {
      // Missing / invalid numeric value stays visibly empty, never coerced to 0.
      return emptyCell(ref, styleOverride ?? DATA_STYLE[type]);
    }
    const value = type === 'percent' ? numeric / 100 : numeric;
    if (type === 'integer' && !Number.isInteger(numeric)) {
      return `<c r="${ref}" s="${styleOverride ?? DATA_STYLE[type]}"><v>${numeric}</v></c>`;
    }
    return `<c r="${ref}" s="${styleOverride ?? DATA_STYLE[type]}"><v>${value}</v></c>`;
  }
  if (type === 'date' || type === 'datetime') {
    const serial = excelSerial(raw, type === 'date');
    if (serial == null) {
      if (typeof raw === 'string' && raw.trim()) {
        return textCell(ref, STYLE.text, raw);
      }
      return emptyCell(ref, styleOverride ?? DATA_STYLE[type]);
    }
    return `<c r="${ref}" s="${styleOverride ?? DATA_STYLE[type]}"><v>${serial}</v></c>`;
  }
  return textCell(ref, styleOverride ?? DATA_STYLE[type], String(raw));
}

function stylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="5">
    <numFmt numFmtId="164" formatCode="#,##0.00"/>
    <numFmt numFmtId="165" formatCode="#,##0"/>
    <numFmt numFmtId="166" formatCode="dd mmm yyyy"/>
    <numFmt numFmtId="167" formatCode="0.0%"/>
    <numFmt numFmtId="168" formatCode="dd mmm yyyy hh:mm"/>
  </numFmts>
  <fonts count="5">
    <font><sz val="11"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/><family val="2"/></font>
    <font><i/><color rgb="FF64748B"/><sz val="9"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><color rgb="FF0F172A"/><sz val="15"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><color rgb="FF0F172A"/><sz val="11"/><name val="Calibri"/><family val="2"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF006494"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEAF2F8"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left/><right/><top/><bottom style="thin"><color rgb="FFD7DEE7"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="20">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="168" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="167" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="165" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="167" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;
}

function worksheetXml<T>(sheet: XlsxSheet<T>): { xml: string; mergedRanges: string[] } {
  const cols = sheet.columns;
  const colCount = cols.length;
  const lastCol = columnLetter(Math.max(colCount - 1, 0));
  const rows: string[] = [];
  const merges: string[] = [];
  const endCol = colCount > 1 ? lastCol : 'A';

  const mergedTextRow = (rowNumber: number, text: string, style: number) => {
    if (colCount > 1) merges.push(`A${rowNumber}:${endCol}${rowNumber}`);
    rows.push(
      `<row r="${rowNumber}"${style === STYLE.title ? ' ht="24" customHeight="1"' : ''}>${textCell(`A${rowNumber}`, style, text)}</row>`
    );
  };

  let rowNumber = 1;
  mergedTextRow(rowNumber++, sheet.title || sheet.name, STYLE.title);
  if (sheet.subtitle) mergedTextRow(rowNumber++, sheet.subtitle, STYLE.subtitle);
  if (sheet.scope) mergedTextRow(rowNumber++, sheet.scope, STYLE.scope);
  if (sheet.subtitle || sheet.scope) rowNumber += 1;
  else rowNumber += 1;

  const headerRow = rowNumber;
  const headerCells = cols.map((col, index) => textCell(`${columnLetter(index)}${headerRow}`, STYLE.header, col.header));
  rows.push(`<row r="${headerRow}" ht="30" customHeight="1">${headerCells.join('')}</row>`);
  rowNumber += 1;

  const dataStartRow = rowNumber;
  if (sheet.rows.length === 0) {
    const message = sheet.emptyMessage || 'No rows returned for this scope and period.';
    if (colCount > 1) merges.push(`A${rowNumber}:${endCol}${rowNumber}`);
    rows.push(`<row r="${rowNumber}">${textCell(`A${rowNumber}`, STYLE.scope, message)}</row>`);
    rowNumber += 1;
  } else {
    for (const row of sheet.rows) {
      const cells = cols.map((col, index) =>
        cellXml(`${columnLetter(index)}${rowNumber}`, col.value(row), col.type ?? 'text')
      );
      rows.push(`<row r="${rowNumber}">${cells.join('')}</row>`);
      rowNumber += 1;
    }
  }
  const dataEndRow = rowNumber - 1;

  if (sheet.totals?.length) {
    rowNumber += 1; // blank separator
    for (const total of sheet.totals) {
      const cells = cols.map((_, index) => {
        if (index === 0) {
          const style = total.cells.some((c) => c.column === 0 && (c.type === 'number' || c.type === 'integer' || c.type === 'currency' || c.type === 'percent'))
            ? STYLE.totalLabel
            : STYLE.totalLabel;
          return total.label ? textCell(`A${rowNumber}`, style, total.label) : emptyCell(`A${rowNumber}`, STYLE.totalLabel);
        }
        const match = total.cells.find((cell) => cell.column === index);
        if (!match) return emptyCell(`${columnLetter(index)}${rowNumber}`, STYLE.totalLabel);
        const requestedType = match.type ?? cols[index]?.type ?? 'text';
        if (requestedType === 'currency') return cellXml(`${columnLetter(index)}${rowNumber}`, match.value, requestedType, STYLE.totalCurrency);
        if (requestedType === 'integer' || requestedType === 'number') return cellXml(`${columnLetter(index)}${rowNumber}`, match.value, requestedType, STYLE.totalInteger);
        if (requestedType === 'percent') return cellXml(`${columnLetter(index)}${rowNumber}`, match.value, requestedType, STYLE.totalPercent);
        return cellXml(`${columnLetter(index)}${rowNumber}`, match.value, requestedType, STYLE.totalText);
      });
      rows.push(`<row r="${rowNumber}">${cells.join('')}</row>`);
      rowNumber += 1;
    }
  }

  if (sheet.notes?.length) {
    rowNumber += 1;
    for (const note of sheet.notes) {
      if (colCount > 1) merges.push(`A${rowNumber}:${endCol}${rowNumber}`);
      rows.push(`<row r="${rowNumber}">${textCell(`A${rowNumber}`, STYLE.scope, note)}</row>`);
      rowNumber += 1;
    }
  }

  const colsXml = cols
    .map((col, index) => {
      const min = index + 1;
      const width = Math.min(Math.max(col.width ?? 18, 8), 60);
      return `<col min="${min}" max="${min}" width="${width}" customWidth="1"/>`;
    })
    .join('');

  const autoFilter = sheet.rows.length > 0
    ? `<autoFilter ref="A${headerRow}:${endCol}${dataEndRow}"/>`
    : '';

  const mergeXml = merges.length
    ? `<mergeCells count="${merges.length}">${merges.map((range) => `<mergeCell ref="${range}"/>`).join('')}</mergeCells>`
    : '';

  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetPr><outlinePr summaryBelow="1"/></sheetPr>
  <dimension ref="A1:${endCol}${rowNumber - 1}"/>
  <sheetViews>
    <sheetView workbookViewId="0" showGridLines="0">
      <pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="15"/>
  <cols>${colsXml}</cols>
  <sheetData>${rows.join('')}</sheetData>
  ${autoFilter}
  ${mergeXml}
</worksheet>`;
  return { xml, mergedRanges: merges };
}

function workbookXml(sheetNames: string[]): string {
  const sheets = sheetNames
    .map((name, index) => `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <workbookPr/>
  <bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="15000"/></bookViews>
  <sheets>${sheets}</sheets>
  <calcPr calcId="191029" fullCalcOnLoad="0"/>
</workbook>`;
}

function workbookRelsXml(sheetCount: number): string {
  const sheets = Array.from({ length: sheetCount }, (_, index) =>
    `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`
  ).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets}
  <Relationship Id="rId${sheetCount + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;
}

function contentTypesXml(sheetCount: number): string {
  const sheets = Array.from({ length: sheetCount }, (_, index) =>
    `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  ).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  ${sheets}
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;
}

function rootRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;
}

function corePropsXml(title: string, now: Date): string {
  const iso = now.toISOString().replace(/\.\d{3}Z$/, 'Z');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(title)}</dc:title>
  <dc:creator>Tycoon</dc:creator>
  <cp:lastModifiedBy>Tycoon</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified>
</cp:coreProperties>`;
}

function appPropsXml(sheetNames: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>Tycoon</Application>
  <HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>Worksheets</vt:lpstr></vt:variant><vt:variant><vt:i4>${sheetNames.length}</vt:i4></vt:variant></vt:vector></HeadingPairs>
  <TitlesOfParts><vt:vector size="${sheetNames.length}" baseType="lpstr">${sheetNames.map((name) => `<vt:lpstr>${escapeXml(name)}</vt:lpstr>`).join('')}</vt:vector></TitlesOfParts>
</Properties>`;
}

// ---- ZIP (stored, no compression) ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i += 1) {
    crc = CRC_TABLE[(crc ^ (data[i] ?? 0)) & 0xFF]! ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  const time = ((date.getHours() & 0x1F) << 11) | ((date.getMinutes() & 0x3F) << 5) | ((Math.floor(date.getSeconds() / 2)) & 0x1F);
  const d = (((year - 1980) & 0x7F) << 9) | (((date.getMonth() + 1) & 0x0F) << 5) | (date.getDate() & 0x1F);
  return { time, date: d };
}

function buildZip(files: Array<{ name: string; data: Uint8Array }>, now: Date): Uint8Array {
  const encoder = new TextEncoder();
  const { time, date } = dosDateTime(now);
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const data = file.data;
    const crc = crc32(data);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034B50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // method: stored
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    localParts.push(local, data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014B50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra
    cv.setUint16(32, 0, true); // comment
    cv.setUint16(34, 0, true); // disk
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length + data.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054B50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

export function buildXlsxWorkbook<T = unknown>(
  sheets: Array<XlsxSheet<T>>,
  options: { creatorTitle?: string; now?: Date } = {}
): Uint8Array {
  if (!sheets.length) throw new Error('A workbook requires at least one sheet');
  const used = new Set<string>();
  const names = sheets.map((sheet) => sanitizeSheetName(sheet.name, used));
  const encoder = new TextEncoder();
  const now = options.now ?? new Date();

  const files: Array<{ name: string; data: Uint8Array }> = [
    { name: '[Content_Types].xml', data: encoder.encode(contentTypesXml(sheets.length)) },
    { name: '_rels/.rels', data: encoder.encode(rootRelsXml()) },
    { name: 'docProps/core.xml', data: encoder.encode(corePropsXml(options.creatorTitle || 'Tycoon report', now)) },
    { name: 'docProps/app.xml', data: encoder.encode(appPropsXml(names)) },
    { name: 'xl/workbook.xml', data: encoder.encode(workbookXml(names)) },
    { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRelsXml(sheets.length)) },
    { name: 'xl/styles.xml', data: encoder.encode(stylesXml()) },
  ];

  sheets.forEach((sheet, index) => {
    const { xml } = worksheetXml({ ...sheet, name: names[index] ?? sheet.name });
    files.push({ name: `xl/worksheets/sheet${index + 1}.xml`, data: encoder.encode(xml) });
  });

  return buildZip(files, now);
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function downloadXlsx(filename: string, bytes: Uint8Array): void {
  if (typeof document === 'undefined') return;
  const safeName = filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const blob = new Blob([buffer], { type: XLSX_MIME });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
