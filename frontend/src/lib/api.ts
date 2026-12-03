import { locale, t } from './language';
import type { paths } from '@/generated/api';

type JsonGet<Body> = { get: { responses: { 200: { content: { 'application/json': Body } } } } };
export type GetPath = {
  [P in keyof paths]: paths[P] extends JsonGet<unknown> ? P : never;
}[keyof paths];
export type ResponseBody<P extends GetPath> = paths[P] extends JsonGet<infer Body> ? Body : never;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;

  readonly fields: { path: string; message?: string }[];

  constructor(
    status: number,
    code: string,
    requestId?: string,
    fields: { path: string; message?: string }[] = [],
    message = code,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.fields = fields;
  }
}

export function apiUrl(path: GetPath, query = '', id?: string) {
  const endpoint = id === undefined ? path : path.replace('{id}', encodeURIComponent(id));
  return query ? endpoint + '?' + query : endpoint;
}

let csrfToken: string | null = null;

export function setCsrfToken(value: string | null) {
  csrfToken = value;
}

/** Same-origin requests are proxied to the backend by Vite during development. */
export async function getJson<Path extends GetPath>(
  path: Path,
  signal?: AbortSignal,
  query = '',
  id?: string,
): Promise<ResponseBody<Path>> {
  return requestJson<ResponseBody<Path>>(apiUrl(path, query, id), { signal });
}

export async function requestApi(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  headers.set('Accept-Language', locale);
  const tokenAtStart = csrfToken;
  const apiRequest = url.startsWith('/api/v1/');
  if (tokenAtStart && apiRequest && !['GET', 'HEAD'].includes(init.method ?? 'GET')) {
    headers.set('X-CSRF-Token', tokenAtStart);
  }
  const response = await fetch(url, {
    ...init,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (
      apiRequest &&
      tokenAtStart &&
      tokenAtStart === csrfToken &&
      (response.status === 401 || body?.code === 'CSRF_INVALID')
    ) {
      window.dispatchEvent(new Event('la-moto:session-expired'));
    }
    throw new ApiError(
      response.status,
      body?.code ?? 'REQUEST_FAILED',
      body?.requestId,
      body?.fields,
      typeof body?.message === 'string' ? t(body.message) : undefined,
    );
  }
  return response;
}

export async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await requestApi(url, init);
  return response.json();
}
