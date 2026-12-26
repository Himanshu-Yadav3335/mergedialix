import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { savePipelineSchema } from '@mergedialix/shared';
import { applyMove, reorder, stageDrafts, stageInk } from '../src/lib/pipeline';

test('stage settings keep legacy identity and colour when reordered', () => {
  const stages = stageDrafts(['New', 'Won'].map((name, index) => ({
    id: String(index).repeat(24), companyId: 'company', name, position: index,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
  })));
  const moved = reorder(stages, 1, -1);
  assert.equal(moved[0]?.name, 'Won');
  assert.equal(moved[0]?.color, 'amber');
  assert.equal(moved[1]?.id, stages[0]?.id);
  assert.deepEqual(reorder(moved, 0, 1), stages);
  assert.equal(reorder(stages, 0, -1), stages);
  assert.equal(reorder(stages, 1, 1), stages);
  assert.deepEqual(savePipelineSchema.parse({ stages: moved }).stages, moved);
});

test('stage colours are consistent for the board, chart and list', () => {
  assert.equal(stageInk(0, 'green'), stageInk(4));
  assert.notEqual(stageInk(0), stageInk(1));
  assert.equal(stageInk(8), stageInk(0));
});

test('moves replace the saved card once and remove it from a filtered source stage', () => {
  const items = [{ id: '1', statusId: 'new' }, { id: '2', statusId: 'new' }];
  const saved = { id: '1', statusId: 'won' };
  assert.deepEqual(applyMove(items, saved, ''), [saved, items[1]]);
  assert.deepEqual(applyMove(items, saved, 'new'), [items[1]]);
  assert.equal(items[0]?.statusId, 'new');
});
