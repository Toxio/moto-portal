import { createHash, createHmac } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { isLoopback } from '../config.js';

export const providers = ['google', 'telegram', 'facebook'] as const;
export type Provider = (typeof providers)[number];
interface Credentials {
  clientId: string;
  clientSecret: string;
}
export interface OAuthConfig {
  origin: string;
  providers: Partial<Record<Provider, Credentials>>;
}

export function readOAuthConfig(env: NodeJS.ProcessEnv): OAuthConfig {
  const configured: OAuthConfig['providers'] = {};
  for (const provider of providers) {
    const prefix = provider.toUpperCase();
    const clientId = env[prefix + '_CLIENT_ID']?.trim();
    const clientSecret = env[prefix + '_CLIENT_SECRET']?.trim();
    if (clientId && clientSecret) configured[provider] = { clientId, clientSecret };
    else if (clientId || clientSecret)
      throw new Error('Incomplete OAuth configuration for ' + provider);
  }
  if (!env.APP_ORIGIN) {
    if (Object.keys(configured).length)
      throw new Error('APP_ORIGIN is required when OAuth is enabled');
    return {
      origin: env.NODE_ENV === 'production' ? '' : 'http://localhost:5173',
      providers: configured,
    };
  }
  const url = new URL(env.APP_ORIGIN);
  const local =
    env.NODE_ENV !== 'production' && url.protocol === 'http:' && isLoopback(url.hostname);
  if (
    url.username ||
    url.password ||
    url.href !== url.origin + '/' ||
    (!local && url.protocol !== 'https:')
  )
    throw new Error('APP_ORIGIN must be an HTTPS origin (HTTP on loopback in development)');
  return { origin: url.origin, providers: configured };
}

const graph = 'https://graph.facebook.com/v27.0';
const endpoints = {
  google: {
    auth: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
  },
  telegram: { auth: 'https://oauth.telegram.org/auth', token: 'https://oauth.telegram.org/token' },
  facebook: {
    auth: 'https://www.facebook.com/v27.0/dialog/oauth',
    token: graph + '/oauth/access_token',
  },
} as const;
const oidc = {
  google: {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    keys: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
  },
  telegram: {
    issuer: 'https://oauth.telegram.org',
    keys: createRemoteJWKSet(new URL('https://oauth.telegram.org/.well-known/jwks.json')),
  },
};

export function sha256(value: string) {
  return createHash('sha256').update(value).digest('base64url');
}

export function redirectUri(origin: string, provider: Provider) {
  return origin + '/api/v1/auth/' + provider + '/callback';
}

export function authorizationUrl(
  provider: Provider,
  clientId: string,
  redirect: string,
  state: string,
  verifier: string,
) {
  const url = new URL(endpoints[provider].auth);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: 'code',
    state,
    scope: provider === 'facebook' ? 'public_profile' : 'openid profile',
  }).toString();
  if (provider !== 'facebook') {
    url.searchParams.set('code_challenge', sha256(verifier));
    url.searchParams.set('code_challenge_method', 'S256');
    if (provider === 'google') url.searchParams.set('nonce', sha256('nonce:' + verifier));
  }
  return url.href;
}

async function fetchJson(url: string, init: RequestInit) {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Provider request failed');
  return response.json();
}

export async function exchangeIdentity(
  provider: Provider,
  credentials: Credentials,
  redirect: string,
  code: string,
  verifier: string,
) {
  const { clientId, clientSecret } = credentials;
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirect,
    client_id: clientId,
  });
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (provider !== 'facebook') body.set('code_verifier', verifier);
  if (provider === 'telegram') {
    headers.Authorization =
      'Basic ' + Buffer.from(clientId + ':' + clientSecret).toString('base64');
  } else body.set('client_secret', clientSecret);
  const tokens = await fetchJson(endpoints[provider].token, { method: 'POST', headers, body });

  if (provider === 'facebook') {
    if (typeof tokens.access_token !== 'string' || !tokens.access_token)
      throw new Error('Missing token');
    const token = tokens.access_token;
    const debug = new URL(graph + '/debug_token');
    debug.searchParams.set('input_token', token);
    const { data } = await fetchJson(debug.href, {
      headers: { Authorization: 'Bearer ' + clientId + '|' + clientSecret },
    });
    if (
      data?.is_valid !== true ||
      data.type !== 'USER' ||
      data.app_id !== clientId ||
      !data.user_id
    )
      throw new Error('Invalid Facebook token');
    const profile = new URL(graph + '/me');
    profile.searchParams.set('fields', 'id,name');
    profile.searchParams.set(
      'appsecret_proof',
      createHmac('sha256', clientSecret).update(token).digest('hex'),
    );
    const user = await fetchJson(profile.href, { headers: { Authorization: 'Bearer ' + token } });
    if (typeof user.id !== 'string' || user.id !== data.user_id)
      throw new Error('Unexpected Facebook subject');
    return { subject: user.id, name: displayName(user.name) };
  }

  const { issuer, keys } = oidc[provider];
  if (typeof tokens.id_token !== 'string') throw new Error('Missing ID token');
  const { payload } = await jwtVerify(tokens.id_token, keys, {
    issuer,
    audience: clientId,
    algorithms: ['RS256'],
    requiredClaims: ['sub', 'iat', 'exp'],
    maxTokenAge: '10 minutes',
    clockTolerance: 5,
  });
  if (
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    payload.sub.length > 255 ||
    (((Array.isArray(payload.aud) && payload.aud.length > 1) || payload.azp !== undefined) &&
      payload.azp !== clientId) ||
    (provider === 'google' && payload.nonce !== sha256('nonce:' + verifier))
  )
    throw new Error('Unexpected OIDC claims');
  return { subject: payload.sub, name: displayName(payload.name ?? payload.preferred_username) };
}

function displayName(name: unknown) {
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : 'Мотоциклист';
}
