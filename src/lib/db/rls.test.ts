import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';

// Supabase's public Data API reads tables as the "anon" or "authenticated" role. With row level security on
// and no policies, those roles see no rows, while the studio (the tables' owner) still reads and writes.
let mod: typeof import('./index');
const TABLES = ['settings', 'profiles', 'accounts', 'videos', 'posts'];

beforeAll(async () => {
  process.env.SUPABASE_DATABASE_URL = 'memory://';
  mod = await import('./index');
});

describe('row level security', { timeout: 60_000 }, () => {
  it('is on for every studio table', async () => {
    const d = await mod.db();
    const rows = await d.execute(sql`select relname, relrowsecurity from pg_class where relname in ('settings','profiles','accounts','videos','posts')`);
    const list = (rows as unknown as { rows: { relname: string; relrowsecurity: boolean }[] }).rows;
    expect(list.map((r) => r.relname).sort()).toEqual([...TABLES].sort());
    expect(list.every((r) => r.relrowsecurity)).toBe(true);
  });

  it('hides every row from the public API role, even with table grants, while the studio still sees them', async () => {
    const d = await mod.db();
    await d.execute(sql`insert into accounts (platform, external_id, name, tokens, connected_at) values ('youtube', 'c1', 'Channel', 'secret-tokens', 1)`);
    // Supabase grants these roles access to tables in the public schema by default.
    await d.execute(sql`create role anon nologin`);
    await d.execute(sql`grant select, insert, update, delete on all tables in schema public to anon`);

    const asOwner = (await d.execute(sql`select count(*)::int as n from accounts`)) as unknown as { rows: { n: number }[] };
    expect(asOwner.rows[0].n).toBe(1);

    await d.execute(sql`set role anon`);
    try {
      const asPublic = (await d.execute(sql`select count(*)::int as n from accounts`)) as unknown as { rows: { n: number }[] };
      expect(asPublic.rows[0].n).toBe(0);
      await expect(d.execute(sql`insert into videos (id, name, file_name, file_key, file_size, mime, shape, platforms, upload_state, seo_state, created_at) values ('x', 'x', 'x', 'x', 1, 'video/mp4', 'vertical', '{}', 'ready', 'ready', 1)`)).rejects.toMatchObject({ cause: { message: expect.stringMatching(/row-level security/) } });
    } finally {
      await d.execute(sql`reset role`);
    }
  });
});
