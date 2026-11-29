import { beforeAll, describe, expect, it } from 'vitest';

// Which database errors get another try. No database needed: the reads are fakes.
let withDbRetry: typeof import('./index').withDbRetry;

beforeAll(async () => {
  process.env.SUPABASE_DATABASE_URL = 'memory://';
  ({ withDbRetry } = await import('./index'));
});

const failure = (code: string) => Object.assign(new Error(`failed: ${code}`), { code });

function flaky(codes: string[]) {
  let calls = 0;
  const read = async () => {
    const code = codes[calls++];
    if (code) throw failure(code);
    return 'rows';
  };
  return { read, calls: () => calls };
}

describe('withDbRetry', () => {
  it('tries again when the pooler is slow to connect', async () => {
    const r = flaky(['CONNECT_TIMEOUT']);
    await expect(withDbRetry(r.read)).resolves.toBe('rows');
    expect(r.calls()).toBe(2);
  });

  it('tries again when the pooler drops the connection (SQL state class 08)', async () => {
    const r = flaky(['08006']);
    await expect(withDbRetry(r.read)).resolves.toBe('rows');
    expect(r.calls()).toBe(2);
  });

  it('tries a third time when the second try also loses its connection', async () => {
    const r = flaky(['CONNECTION_CLOSED', 'CONNECT_TIMEOUT']);
    await expect(withDbRetry(r.read)).resolves.toBe('rows');
    expect(r.calls()).toBe(3);
  });

  it('gives up after three tries', async () => {
    const r = flaky(['ECONNRESET', 'ECONNRESET', 'ECONNRESET', 'ECONNRESET']);
    await expect(withDbRetry(r.read)).rejects.toMatchObject({ code: 'ECONNRESET' });
    expect(r.calls()).toBe(3);
  });

  it('does not run a wrong query again', async () => {
    const r = flaky(['42P01']);
    await expect(withDbRetry(r.read)).rejects.toMatchObject({ code: '42P01' });
    expect(r.calls()).toBe(1);
  });

  it('gives the second try a time limit too', async () => {
    let calls = 0;
    const started = Date.now();
    const read = () => { calls++; return new Promise<string>(() => {}); }; // never answers
    await expect(withDbRetry(read, 200)).rejects.toMatchObject({ code: 'READ_TIMEOUT' });
    expect(calls).toBe(3);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});
