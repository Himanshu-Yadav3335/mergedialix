import { createUserSchema, type UserResponse, type UserListResponse, type UpdateUserInput } from '@mergedialix/shared';

export async function directory(fetchPage: (url: string) => Promise<UserListResponse>) {
  const members: UserResponse[] = [];
  let cursor: string | null = null;
  do {
    const page: UserListResponse = await fetchPage('/users?limit=100' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    members.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return members;
}

export function memberInput(data: FormData, original?: UserResponse) {
  const role = data.get('role');
  const parsed = createUserSchema.safeParse({
    name: data.get('name'), phone: data.get('phone'), role,
    email: data.get('email') || undefined,
    managerId: role === 'rep' ? data.get('managerId') || undefined : undefined,
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Check the member details.');
  const next = parsed.data;
  if (!original) return next;

  const changes: UpdateUserInput = {};
  if (original.name !== next.name) changes.name = next.name;
  if (original.phone !== next.phone) changes.phone = next.phone;
  if (original.email !== next.email && next.email) changes.email = next.email;
  if (original.role !== next.role) changes.role = next.role;
  if (next.role === 'rep' && original.managerId !== next.managerId) changes.managerId = next.managerId ?? null;
  return changes;
}
