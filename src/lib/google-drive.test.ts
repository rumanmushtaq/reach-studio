import { describe, expect, it, vi } from 'vitest';
import { driveFile, projectNumber } from './google-drive';

describe('adding videos from Google Drive', () => {
  it('takes the project number the picker needs from the OAuth client ID', () => {
    expect(projectNumber('1234567890-abc123.apps.googleusercontent.com')).toBe('1234567890');
  });

  it('downloads a picked file with the Drive token, reporting progress, as a File the upload takes', async () => {
    const send = vi.fn(async () => new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 }));
    const progress: number[] = [];
    const file = await driveFile({ id: 'abc', name: 'Ghulo Ep02.mp4', mimeType: 'video/mp4', sizeBytes: '4' }, 'tok', (p) => progress.push(p), send);
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://www.googleapis.com/drive/v3/files/abc?alt=media');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(file).toBeInstanceOf(File);
    expect([file.name, file.type, file.size]).toEqual(['Ghulo Ep02.mp4', 'video/mp4', 4]);
    expect(progress.at(-1)).toBe(1);
  });

  it('says what went wrong when Drive refuses', async () => {
    const doc = { id: 'x', name: 'Ep.mp4', mimeType: 'video/mp4' };
    await expect(driveFile(doc, 'tok', undefined, async () => new Response('', { status: 401 }))).rejects.toThrow('sign-in expired');
    await expect(driveFile(doc, 'tok', undefined, async () => new Response('', { status: 404 }))).rejects.toThrow('did not give "Ep.mp4" (404)');
  });
});
