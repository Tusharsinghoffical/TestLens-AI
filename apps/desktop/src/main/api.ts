import {
  AppError,
  type ApiResponse,
  type CreateSessionInput,
  type ErrorCode,
  type ProjectRow,
  type SessionRow,
} from '@testlens/shared';
import { getAccessToken, getWebUrl } from './auth';

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json');
  if (token) {
    headers.set('authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${getWebUrl()}${path}`, {
    ...init,
    headers,
  });

  const json = (await res.json()) as ApiResponse<T>;
  if (!json.ok) {
    throw new AppError(
      (json.error.code as ErrorCode) || 'INTERNAL_ERROR',
      json.error.message,
      json.error.details,
    );
  }

  return json.data;
}

export async function fetchProjects(): Promise<ProjectRow[]> {
  return apiFetch<ProjectRow[]>('/api/projects');
}

export async function createRemoteSession(input: CreateSessionInput): Promise<SessionRow> {
  return apiFetch<SessionRow>('/api/sessions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function fetchRemoteSession(sessionId: string): Promise<SessionRow> {
  return apiFetch<SessionRow>(`/api/sessions/${encodeURIComponent(sessionId)}`);
}
