import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { directory, invitationFeedback, invitationLabel, memberInput } from '../src/lib/members';

const rep = {
  id: '1', name: 'Test Rep', role: 'rep', phone: '+14155552671', isActive: true,
  managerId: 'a'.repeat(24), companyId: '2', createdAt: '', updatedAt: '',
} as const;

test('email feedback distinguishes queued, unconfirmed and manual invitations', () => {
  assert.match(invitationFeedback('queued'), /queued/);
  assert.match(invitationFeedback('unconfirmed'), /could not be confirmed.*Copy/);
  assert.equal(invitationFeedback(undefined), 'Copy this link and share it privately.');
});

test('invitation badges follow expiry and hide for inactive accounts', () => {
  const member = { ...rep, invitationStatus: 'pending', invitationExpiresAt: new Date(100).toISOString() } as const;
  assert.equal(invitationLabel(member, 99), 'Invite pending');
  assert.equal(invitationLabel(member, 100), 'Link expired');
  assert.equal(invitationLabel({ ...member, isActive: false }), '');
  assert.equal(invitationLabel({ ...member, invitationStatus: 'accepted' }), 'Password set');
  assert.equal(invitationLabel({ ...member, invitationStatus: 'ready' }), 'Not invited');
});

function form() {
  const data = new FormData();
  for (const [key, value] of Object.entries(rep)) data.set(key, String(value));
  return data;
}

test('creating a manager omits tenant and rep assignment fields', () => {
  const data = form();
  data.set('role', 'manager');
  assert.deepEqual(JSON.parse(JSON.stringify(memberInput(data))), {
    name: rep.name, phone: rep.phone, role: 'manager',
  });
});

test('reassignment updates only the manager', () => {
  const data = form();
  data.set('managerId', 'b'.repeat(24));
  assert.deepEqual(memberInput(data, rep), { managerId: 'b'.repeat(24) });
});

test('unassigning sends an explicit null', () => {
  const data = form();
  data.set('managerId', '');
  assert.deepEqual(memberInput(data, rep), { managerId: null });
});

test('directory includes members beyond the first hundred', async () => {
  const rows = await directory(async url => {
    if (url === '/users?limit=100') return { items: Array(100).fill(rep), nextCursor: 'abc' };
    assert.equal(url, '/users?limit=100&cursor=abc');
    return { items: [{ ...rep, id: 'last' }], nextCursor: null };
  });
  assert.equal(rows.length, 101);
  assert.equal(rows.at(-1)?.id, 'last');
});
