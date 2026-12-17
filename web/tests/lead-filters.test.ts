import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { activeKeys, canDeleteLead, emptyFilters, leadListPath } from '../src/lib/lead-filters';

test('name and exact phone survive encoding and pagination', () => {
  const filters = { ...emptyFilters, name: '  A+B & Co  ', phone: '+919876543210', tag: '  ' };
  assert.deepEqual(activeKeys(filters), ['name', 'phone']);
  const query = new URL(leadListPath(filters, 'next'), 'http://localhost').searchParams;
  assert.equal(query.get('name'), 'A+B & Co');
  assert.equal(query.get('phone'), '+919876543210');
  assert.equal(query.get('cursor'), 'next');
  assert.equal(query.has('tag'), false);
});

test('clearing filters resets the query to the first page', () => {
  assert.equal(leadListPath(emptyFilters, null), '/leads?limit=20');
});

test('only managers and admins see delete controls', () => {
  assert.equal(canDeleteLead('rep'), false);
  assert.equal(canDeleteLead('manager'), true);
  assert.equal(canDeleteLead('admin'), true);
});
