import { createLeadSchema, type ImportResult } from '@mergedialix/shared';

export const fields = {
  name: 'Name', phone: 'Phone', email: 'Email', source: 'Source', altPhone: 'Alternate phone',
};
export type Field = keyof typeof fields;
export const keys = Object.keys(fields) as Field[];
export type Mapping = Partial<Record<Field, number>>;
export const maxRows = 500;
export const maxBytes = 1024 * 1024;

export function checkFile(file: Pick<File, 'name' | 'size'>) {
  if (!/\.csv$/i.test(file.name)) throw new Error('Choose a CSV file.');
  if (file.size > maxBytes) throw new Error('Choose a CSV file of 1 MiB or less.');
}

// Comma-delimited UTF-8, including escaped quotes and embedded line breaks.
export function parseCsv(text: string) {
  const records: string[][] = [];
  const numbers: number[] = [];
  let recordNumber = 0;
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  function finishCell() {
    if (row.length >= 50) throw new Error('Use at most 50 columns.');
    row.push(cell.trim());
    cell = '';
    closed = false;
  }
  function finishRow() {
    finishCell();
    recordNumber++;
    if (row.some(Boolean)) {
      records.push(row);
      numbers.push(recordNumber);
    }
    if (records.length > maxRows + 1) throw new Error('Split this file into groups of 500 leads or fewer.');
    row = [];
  }
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (input[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === ',') finishCell();
    else if (c === '\n') finishRow();
    else if (closed) {
      if (c !== ' ' && c !== '\t') throw new Error('Unexpected text after a closing quote.');
    } else if (c === '"') {
      if (cell.trim()) throw new Error('Unexpected quote inside a field.');
      quoted = true;
    } else cell += c;
  }
  if (quoted) throw new Error('A quoted field is missing its closing quote.');
  finishRow();
  const [headers, ...rows] = records;
  if (!headers || headers.length < 2 || !rows.length) {
    throw new Error('Include a comma-separated header and at least one lead.');
  }
  const mapping: Mapping = {};
  const aliases: Record<Field, string[]> = {
    name: ['name', 'fullname', 'leadname'], phone: ['phone', 'mobile', 'phonenumber', 'mobilenumber'],
    email: ['email', 'emailaddress'], source: ['source', 'leadsource'], altPhone: ['altphone', 'alternatephone'],
  };
  for (const key of keys) {
    const index = headers.findIndex(h => aliases[key].includes(h.toLowerCase().replace(/[\s_-]/g, '')));
    if (index >= 0) mapping[key] = index;
  }
  return { headers, rows, mapping, numbers: numbers.slice(1) };
}

export function previewRows(rows: string[][], width: number, mapping: Mapping, numbers?: number[]) {
  const seen = new Set<string>();
  return rows.map((row, index) => {
    const values: Partial<Record<Field, string>> = {};
    for (const key of keys) {
      const position = mapping[key];
      if (position !== undefined && row[position]) values[key] = row[position];
    }
    const parsed = createLeadSchema.safeParse(values);
    let result: ImportResult | undefined;
    if (row.length !== width) result = { status: 'invalid', message: 'Column count differs from header' };
    else if (!parsed.success) result = {
      status: 'invalid',
      message: parsed.error.issues.map(i => 'Invalid ' + String(i.path[0])).join(', '),
    };
    else if (seen.has(parsed.data.phone)) result = { status: 'duplicate' };
    else seen.add(parsed.data.phone);
    const issue = result?.status === 'invalid' ? result.message : result ? 'Duplicate in file' : '';
    return { number: numbers?.[index] ?? index + 2, values, issue, result };
  });
}
