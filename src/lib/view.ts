import 'server-only';
import { cache } from 'react';
import { withDbRetry } from './db';
import type { PostRow, VideoRow } from './db/schema';
import { has } from './env';
import type { Platform } from './seo';
import { PLATFORMS } from './seo';
import * as repo from './repo';
import { downloadUrl } from './storage';

/**
 * A pooler connection that gets out of step can hand one query the rows of another query. Those rows lack the
 * video's columns (seen in production: a video without `platforms` broke every page), so check the shape and
 * let withDbRetry read again on fresh connections.
 */
export function checkRows(videos: unknown[], posts: unknown[]): void {
  const badVideo = videos.find((v) => {
    const x = v as Partial<VideoRow> | null;
    return !x || typeof x.id !== 'string' || !x.platforms || typeof x.platforms !== 'object';
  });
  const badPost = posts.find((p) => {
    const x = p as Partial<PostRow> | null;
    return !x || typeof x.videoId !== 'string' || typeof x.platform !== 'string';
  });
  const bad = badVideo ?? badPost;
  if (bad === undefined) return;
  const shown = bad && typeof bad === 'object' ? `id ${String((bad as { id?: unknown }).id)}, fields ${Object.entries(bad).filter(([, v]) => v !== undefined).map(([k]) => k).join(' ')}` : String(bad);
  console.error(`The database answered with ${badVideo !== undefined ? 'a video' : 'a post'} of the wrong shape (${shown}). Reading again on fresh connections.`);
  throw Object.assign(new Error('The database answered with the wrong rows.'), { code: 'WRONG_ROWS' });
}

// Everything the screens need, as plain data for client components. Cached per request.
export const studioData = cache(async () => {
  const [settings, videos, posts, accounts] = await withDbRetry(async () => {
    const rows = await Promise.all([repo.getSettings(), repo.listVideos(), repo.listPosts(), repo.listAccounts()]);
    checkRows(rows[1], rows[2]);
    return rows;
  });
  const thumbs: Record<string, string> = {};
  const customThumbs: Record<string, string> = {};
  await Promise.all(videos.map(async (v) => {
    if (v.thumbKey) thumbs[v.id] = await downloadUrl(v.thumbKey, 3600);
    if (v.customThumbKey) customThumbs[v.id] = await downloadUrl(v.customThumbKey, 3600);
  }));
  const now = Date.now();
  const connected = Object.fromEntries(PLATFORMS.map((p) => [p, accounts.find((a) => a.platform === p)?.name ?? null])) as Record<Platform, string | null>;
  return {
    now,
    settings,
    videos,
    posts,
    thumbs,
    customThumbs,
    connected,
    // Claude counts as running when it checked in lately. GitHub runs it every 15 minutes, sometimes late.
    setup: { claude: !!settings.helperSeenAt && now - settings.helperSeenAt < 25 * 60_000, storage: has.storage(), google: has.google(), meta: has.meta() },
  };
});

export type StudioData = Awaited<ReturnType<typeof studioData>>;
