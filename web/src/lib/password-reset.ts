import { resetPasswordSchema } from '@mergedialix/shared';

export function resetInput(token: string, data: FormData) {
  const parsed = resetPasswordSchema.safeParse({ token, password: data.get('password') });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Check your password.');
  if (data.get('confirm') !== parsed.data.password) throw new Error('Passwords do not match.');
  return parsed.data;
}
