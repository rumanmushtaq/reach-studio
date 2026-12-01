import { NextRequest } from 'next/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// The studio has one owner. A second account (user B) may sign in to Supabase, but must not reach any page,
// server action or API route, so it can never see the owner's (user A's) data.
let claims: Record<string, unknown> | null = null;
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { getClaims: async () => ({ data: claims ? { claims } : null, error: null }) } }),
}));

let middleware: typeof import('./middleware').middleware;
beforeAll(async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://abcdefghijklmnopqrst.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
  ({ middleware } = await import('./middleware'));
});

const USER_A = { sub: 'a', email: 'a@example.com', aal: 'aal1', app_metadata: { studio_owner: true } };
const USER_B = { sub: 'b', email: 'b@example.com', aal: 'aal1', app_metadata: {} };
const signedIn = { cookie: 'sb-abcdefghijklmnopqrst-auth-token=x' };

function visit(path: string, method = 'GET') {
  return middleware(new NextRequest(new URL(path, 'https://studio.test'), { method, headers: signedIn }));
}

// Every screen with data, a server action (a POST to a page) and every signed-in API route.
const PAGES = ['/', '/videos/v1', '/library', '/calendar', '/upload', '/settings', '/accounts'];
const APIS = ['/api/uploads', '/api/videos/v1/state', '/api/videos/v1/uploaded', '/api/tiktok-helper', '/api/oauth/google/start', '/api/oauth/meta/start'];

describe('user B (signed in, not the owner)', () => {
  beforeAll(() => { claims = USER_B; });

  it.each(PAGES)('is sent to sign-in from %s', async (path) => {
    const res = await visit(path);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://studio.test/login?reason=not-owner');
  });

  it('cannot run a server action', async () => {
    const res = await visit('/videos/v1', 'POST');
    expect(res.headers.get('location')).toContain('/login');
  });

  it.each(APIS)('gets 401 from %s', async (path) => {
    expect((await visit(path)).status).toBe(401);
  });
});

describe('user A (the owner)', () => {
  beforeAll(() => { claims = USER_A; });

  it.each([...PAGES, ...APIS])('reaches %s', async (path) => {
    const res = await visit(path);
    expect(res.headers.get('location')).toBeNull();
    expect(res.status).toBe(200);
  });
});

describe('nobody signed in', () => {
  beforeAll(() => { claims = null; });

  it('is sent to sign-in', async () => {
    const res = await middleware(new NextRequest(new URL('/', 'https://studio.test')));
    expect(res.headers.get('location')).toBe('https://studio.test/login');
  });
});
