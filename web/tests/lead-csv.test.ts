import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { checkFile, parseCsv, previewRows } from '../src/lib/lead-csv';

test('accepts the stated limits and rejects larger or non-CSV files', () => {
  checkFile({ name: 'leads.CSV', size: 1048576 });
  assert.throws(() => checkFile({ name: 'leads.csv', size: 1048577 }));
  assert.throws(() => checkFile({ name: 'leads.xlsx', size: 10 }));
  assert.equal(parseCsv('name,phone\n' + 'x,y\n'.repeat(500)).rows.length, 500);
});

test('accepts BOM, CRLF, escaped quotes, multiline fields and header aliases', () => {
  const csv = parseCsv('\uFEFFFull Name,Mobile,Source\r\n"Lee, ""A""",9876510102,"Trade\r\nshow"\r\n');
  assert.deepEqual(csv.mapping, { name: 0, phone: 1, source: 2 });
  assert.deepEqual(csv.rows, [['Lee, "A"', '9876510102', 'Trade\nshow']]);
});

test('uses mapped columns and flags invalid rows and normalized duplicates', () => {
  const csv = parseCsv('Contact,Person\n9876510102,A\n+919876510102,B\nbad,C\n9876510103,D,extra');
  const result = previewRows(csv.rows, 2, { phone: 0, name: 1 });
  assert.deepEqual(result.map(r => r.issue), [
    '', 'Duplicate in file', 'Invalid phone', 'Column count differs from header',
  ]);
  assert.equal(result[0]?.values.name, 'A');
});

test('keeps spreadsheet row numbers when blank lines are ignored', () => {
  const sheet = parseCsv('Name,Phone\n\nA,9876510102\n\nB,invalid');
  const rows = previewRows(sheet.rows, sheet.headers.length, sheet.mapping, sheet.numbers);
  assert.deepEqual(rows.map(row => row.number), [3, 5]);
  assert.equal(rows[1]?.result?.status, 'invalid');
});

test('rejects malformed, empty and oversized input', () => {
  assert.throws(() => parseCsv('a,'.repeat(50) + 'b\nx,y'));
  for (const text of ['', 'name,phone', 'a,b\n"broken,1', 'a,b\n"x"q,1', 'a,b\n' + 'x,y\n'.repeat(501)]) {
    assert.throws(() => parseCsv(text));
  }
});
