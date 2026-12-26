import type { ContactInput, ContactResponse, RegistrationInput, CompleteRegistrationInput, ResetPasswordInput, AcceptInvitationInput, AuthTokensResponse } from '@mergedialix/shared';

const BASE = `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/api/v1`;
const KEY = 'mdx_refresh';

let accessToken: string | null = null;
let refreshing: Promise<AuthTokensResponse | null> | null = null;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  try {
    return await fetch(`${BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Please try again.');
  }
}

async function read<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, data?.message ?? 'Something went wrong', data?.code, data?.details);
  }
  return data as T;
}

function save(tokens: AuthTokensResponse): AuthTokensResponse {
  accessToken = tokens.accessToken;
  localStorage.setItem(KEY, tokens.refreshToken);
  return tokens;
}

export function clearSession(): void {
  accessToken = null;
  localStorage.removeItem(KEY);
}

async function doRefresh(): Promise<AuthTokensResponse | null> {
  const refreshToken = localStorage.getItem(KEY);
  if (!refreshToken) return null;
  const res = await send('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  });
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    clearSession();
    return null;
  }
  return save(await read<AuthTokensResponse>(res));
}

/**
 * Refresh tokens rotate, so only one refresh may run at a time,
 * both within this tab and across tabs.
 */
export function refreshSession(): Promise<AuthTokensResponse | null> {
  refreshing ??= (
    navigator.locks
      ? navigator.locks.request(KEY, doRefresh).then((result) => result)
      : doRefresh()
  ).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** Authenticated request. Refreshes once when the access token has expired. */
async function authenticated(path: string, init?: RequestInit): Promise<Response> {
  let res = await send(path, init);
  if (res.status === 401) {
    if (!(await refreshSession())) {
      window.location.assign('/login');
    } else {
      res = await send(path, init);
    }
  }
  return res;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  return read<T>(await authenticated(path, init));
}

export async function fetchCsv(path: string): Promise<Blob> {
  const response = await authenticated(path);
  if (!response.ok) return read<never>(response);
  if (!response.headers.get('content-type')?.startsWith('text/csv')) {
    throw new Error('Expected a CSV file. Please retry.');
  }
  return response.blob();
}

export async function sendContact(input: ContactInput): Promise<ContactResponse> {
  return read<ContactResponse>(await send('/contact', { method: 'POST', body: JSON.stringify(input) }));
}

export async function requestRegistration(details: RegistrationInput): Promise<void> {
  await read(await send('/auth/register', { method: 'POST', body: JSON.stringify(details) }));
}

export async function reviewRegistration(token: string): Promise<RegistrationInput> {
  return read<RegistrationInput>(await send('/auth/register/review', {
    method: 'POST', body: JSON.stringify({ token }),
  }));
}

export async function completeRegistration(input: CompleteRegistrationInput): Promise<void> {
  const response = await send('/auth/register/complete', { method: 'POST', body: JSON.stringify(input) });
  save(await read<AuthTokensResponse>(response));
}

export async function forgotPassword(email: string): Promise<void> {
  await read(await send('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }));
}

export async function resetPassword(input: ResetPasswordInput): Promise<void> {
  await read(await send('/auth/reset-password', { method: 'POST', body: JSON.stringify(input) }));
  clearSession();
}

export async function acceptInvitation(input: AcceptInvitationInput): Promise<void> {
  return read<void>(await send('/auth/accept-invitation', {
    method: 'POST', body: JSON.stringify(input),
  }));
}

export async function login(email: string, password: string): Promise<AuthTokensResponse> {
  const res = await send('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return save(await read<AuthTokensResponse>(res));
}

export async function logout(): Promise<void> {
  const refreshToken = localStorage.getItem(KEY);
  try {
    if (refreshToken) {
      await send('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) });
    }
  } finally {
    clearSession();
  }
}
