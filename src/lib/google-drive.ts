// Browser-only: add videos from Google Drive. Google's own file picker opens in a pop-up; the studio may then
// read only the files picked there (the drive.file permission), downloads them, and hands them to the normal
// upload as if they came from the computer. Free: the Picker and Drive APIs, with the studio's Google Cloud project.

export type DriveSetup = { clientId: string; apiKey: string };
type DriveDoc = { id: string; name: string; mimeType: string; sizeBytes?: number | string };

const SCOPE = 'https://www.googleapis.com/auth/drive.file';

// The parts of Google's browser libraries the studio uses.
type TokenClient = { requestAccessToken: (o?: { prompt?: string }) => void };
type GoogleLibs = {
  accounts: { oauth2: { initTokenClient: (o: { client_id: string; scope: string; callback: (r: { access_token?: string; error?: string }) => void; error_callback?: (e: { type?: string }) => void }) => TokenClient } };
  picker: {
    PickerBuilder: new () => PickerBuilder;
    DocsView: new (viewId?: string) => { setIncludeFolders: (b: boolean) => unknown; setMimeTypes: (m: string) => unknown };
    ViewId: { DOCS_VIDEOS: string };
    Feature: { MULTISELECT_ENABLED: string };
    Action: { PICKED: string; CANCEL: string };
  };
};
type PickerBuilder = {
  addView: (v: unknown) => PickerBuilder; enableFeature: (f: string) => PickerBuilder; setOAuthToken: (t: string) => PickerBuilder;
  setDeveloperKey: (k: string) => PickerBuilder; setAppId: (id: string) => PickerBuilder; setTitle: (t: string) => PickerBuilder;
  setCallback: (cb: (d: { action: string; docs?: DriveDoc[] }) => void) => PickerBuilder; build: () => { setVisible: (v: boolean) => void };
};
type Gapi = { load: (name: string, cb: () => void) => void };
const g = () => (window as unknown as { google: GoogleLibs }).google;
const gapi = () => (window as unknown as { gapi: Gapi }).gapi;

const loaded = new Map<string, Promise<void>>();
function script(src: string): Promise<void> {
  if (!loaded.has(src)) {
    loaded.set(src, new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src; el.async = true;
      el.onload = () => resolve();
      el.onerror = () => { loaded.delete(src); reject(new Error('Could not load Google Drive. Check your internet and try again.')); };
      document.head.append(el);
    }));
  }
  return loaded.get(src)!;
}

let token: { value: string; until: number } | null = null; // kept for this visit, so the picker opens at once next time

/** A Drive sign-in token for the files the owner picks; asks Google (a pop-up) when there is none yet. */
async function driveToken(clientId: string): Promise<string> {
  if (token && token.until > Date.now()) return token.value;
  await script('https://accounts.google.com/gsi/client');
  return new Promise((resolve, reject) => {
    const client = g().accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPE,
      callback: (r) => {
        if (!r.access_token) return reject(new Error(r.error === 'access_denied' ? 'Google Drive was not allowed.' : 'Google sign-in did not finish.'));
        token = { value: r.access_token, until: Date.now() + 50 * 60_000 };
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'The Google window was closed.' : 'Google sign-in was blocked. Allow pop-ups for this site and try again.')),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

/** The Google Cloud project number, which the picker needs: it starts the OAuth client ID ("1234-abc.apps…"). */
export const projectNumber = (clientId: string) => clientId.split('-')[0];

/** Opens Google's Drive picker; resolves with the picked videos (empty when the owner closes it). */
export async function pickDriveVideos(setup: DriveSetup): Promise<{ docs: DriveDoc[]; token: string }> {
  const access = await driveToken(setup.clientId);
  await script('https://apis.google.com/js/api.js');
  await new Promise<void>((resolve) => gapi().load('picker', resolve));
  const p = g().picker;
  const view = new p.DocsView(p.ViewId.DOCS_VIDEOS);
  view.setIncludeFolders(true);
  return new Promise((resolve) => {
    new p.PickerBuilder()
      .addView(view)
      .enableFeature(p.Feature.MULTISELECT_ENABLED)
      .setTitle('Choose cartoons from Google Drive')
      .setOAuthToken(access)
      .setDeveloperKey(setup.apiKey)
      .setAppId(projectNumber(setup.clientId))
      .setCallback((d) => {
        if (d.action === p.Action.PICKED) resolve({ docs: d.docs ?? [], token: access });
        else if (d.action === p.Action.CANCEL) resolve({ docs: [], token: access });
      })
      .build()
      .setVisible(true);
  });
}

/** Downloads one picked Drive file as a File the normal upload takes, reporting progress from 0 to 1. */
export async function driveFile(doc: DriveDoc, access: string, onProgress?: (p: number) => void, send: typeof fetch = fetch): Promise<File> {
  const res = await send(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(doc.id)}?alt=media`, { headers: { Authorization: `Bearer ${access}` } });
  if (res.status === 401) { token = null; throw new Error('Google Drive sign-in expired. Choose the video again.'); }
  if (!res.ok) throw new Error(`Google Drive did not give "${doc.name}" (${res.status}).`);
  const total = Number(doc.sizeBytes ?? res.headers.get('content-length') ?? 0);
  const chunks: BlobPart[] = [];
  if (res.body && total) {
    const reader = res.body.getReader();
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      onProgress?.(Math.min(1, got / total));
    }
  } else {
    chunks.push(await res.blob());
  }
  onProgress?.(1);
  return new File(chunks, doc.name, { type: doc.mimeType || 'video/mp4' });
}
