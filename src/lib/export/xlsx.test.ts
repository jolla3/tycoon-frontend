import { describe, expect, it } from 'vitest';
import {
  buildXlsxWorkbook,
  crc32,
  sanitizeSpreadsheetText,
  type XlsxSheet,
} from './xlsx';

interface ZipEntry {
  name: string;
  text: string;
}

/** Minimal reader for the stored-method ZIPs this writer produces. */
function readStoredZip(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  let offset = 0;
  while (offset + 4 <= bytes.length && view.getUint32(offset, true) === 0x04034B50) {
    const method = view.getUint16(offset + 8, true);
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const name = decoder.decode(bytes.slice(offset + 30, offset + 30 + nameLength));
    const dataStart = offset + 30 + nameLength + extraLength;
    expect(method).toBe(0);
    entries.push({ name, text: decoder.decode(bytes.slice(dataStart, dataStart + size)) });
    offset = dataStart + size;
  }
  return entries;
}

function sheet(overrides: Partial<XlsxSheet<Record<string, unknown>>> = {}): XlsxSheet<Record<string, unknown>> {
  return {
    name: 'Charges',
    title: 'Open charge balances',
    subtitle: 'Arrears export',
    scope: 'Period 2026-01 · All accessible estates',
    columns: [
      { header: 'Tenant', width: 24, value: (row) => String(row.tenant) },
      { header: 'Amount', width: 14, type: 'currency', value: (row) => Number(row.amountCents) / 100 },
      { header: 'Days', width: 10, type: 'integer', value: (row) => Number(row.days) },
      { header: 'Due date', width: 14, type: 'date', value: (row) => String(row.dueDate) },
      { header: 'Collection rate', width: 14, type: 'percent', value: (row) => Number(row.rate) },
    ],
    rows: [
      { tenant: 'Amina', amountCents: 125050, days: 12, dueDate: '2026-01-05', rate: 87.5 },
    ],
    ...overrides,
  };
}

describe('crc32', () => {
  it('matches the standard CRC-32 of "hello"', () => {
    expect(crc32(new TextEncoder().encode('hello'))).toBe(0x3610a686);
  });
});

describe('sanitizeSpreadsheetText', () => {
  it('prefixes formula triggers but leaves ordinary text alone', () => {
    expect(sanitizeSpreadsheetText('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(sanitizeSpreadsheetText('+27 700')).toBe("'+27 700");
    expect(sanitizeSpreadsheetText('-1')).toBe("'-1");
    expect(sanitizeSpreadsheetText('@name')).toBe("'@name");
    expect(sanitizeSpreadsheetText('House 4')).toBe('House 4');
  });
});

describe('buildXlsxWorkbook', () => {
  it('writes a valid workbook container with typed worksheet cells', () => {
    const bytes = buildXlsxWorkbook([sheet()], {
      creatorTitle: 'Arrears',
      now: new Date('2026-01-15T10:00:00Z'),
    });
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);

    const entries = readStoredZip(bytes);
    const names = entries.map((entry) => entry.name);
    expect(names).toContain('[Content_Types].xml');
    expect(names).toContain('xl/workbook.xml');
    expect(names).toContain('xl/styles.xml');
    expect(names).toContain('xl/worksheets/sheet1.xml');

    const workbook = entries.find((entry) => entry.name === 'xl/workbook.xml')!.text;
    expect(workbook).toContain('<sheet name="Charges"');
    const contentTypes = entries.find((entry) => entry.name === '[Content_Types].xml')!.text;
    expect(contentTypes).toContain('/xl/worksheets/sheet1.xml');

    const xml = entries.find((entry) => entry.name === 'xl/worksheets/sheet1.xml')!.text;
    expect(xml).toContain('Open charge balances');
    expect(xml).toContain('Period 2026-01');
    expect(xml).toContain('Tenant');
    // Currency cell is numeric and styled, not a text cell.
    expect(xml).toContain('<c r="B6" s="8"><v>1250.5</v></c>');
    // Integer cell.
    expect(xml).toContain('<c r="C6" s="7"><v>12</v></c>');
    // Date cell uses the Excel 1900 serial for 2026-01-05.
    expect(xml).toContain('<c r="D6" s="9"><v>46027</v></c>');
    // Percent points are converted to a true percentage cell.
    expect(xml).toContain('<c r="E6" s="11"><v>0.875</v></c>');
    // Frozen header + auto-filter.
    expect(xml).toContain('state="frozen"');
    expect(xml).toContain('<autoFilter ref="A5:E6"/>');
  });

  it('protects against formula injection in text cells', () => {
    const bytes = buildXlsxWorkbook([
      sheet({
        columns: [{ header: 'Reference', width: 20, value: (row) => String(row.reference) }],
        rows: [{ reference: '=HYPERLINK("http://evil")' }],
      }),
    ]);
    const xml = readStoredZip(bytes).find((entry) => entry.name === 'xl/worksheets/sheet1.xml')!.text;
    expect(xml).toContain("&apos;=HYPERLINK");
    expect(xml).not.toContain('<f>');
  });

  it('renders an honest empty-sheet message and multiple sheets with unique names', () => {
    const bytes = buildXlsxWorkbook([
      sheet({ rows: [], emptyMessage: 'No rows returned for this scope.' }),
      sheet({ name: 'Charges', rows: [], emptyMessage: 'Second sheet.' }),
    ]);
    const entries = readStoredZip(bytes);
    const workbook = entries.find((entry) => entry.name === 'xl/workbook.xml')!.text;
    expect(workbook).toContain('name="Charges"');
    expect(workbook).toContain('name="Charges (2)"');
    const first = entries.find((entry) => entry.name === 'xl/worksheets/sheet1.xml')!.text;
    expect(first).toContain('No rows returned for this scope.');
    expect(first).not.toContain('<autoFilter');
  });

  it('writes totals rows with labels and authoritative values', () => {
    const bytes = buildXlsxWorkbook([
      sheet({
        totals: [
          { label: 'Total', cells: [{ column: 1, value: 1250.5, type: 'currency' }, { column: 2, value: 12, type: 'integer' }] },
        ],
      }),
    ]);
    const xml = readStoredZip(bytes).find((entry) => entry.name === 'xl/worksheets/sheet1.xml')!.text;
    expect(xml).toContain('Total');
    expect(xml).toContain('<c r="B8" s="15"><v>1250.5</v></c>');
    expect(xml).toContain('<c r="C8" s="14"><v>12</v></c>');
  });
});
