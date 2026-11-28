'use client';

import { useEffect, useState } from 'react';
import { CopyLine } from './ClaudeCard';

// One-time setup for "Choose from Google Drive" on the Upload page: free, in the Google Cloud project YouTube uses.
export function GoogleDriveCard({ ready }: { ready: boolean }) {
  const [origin, setOrigin] = useState('https://your-studio.vercel.app');
  useEffect(() => setOrigin(window.location.origin), []);
  return (
    <section className="card claude-card" id="google-drive" aria-labelledby="google-drive-h">
      <div className="row-between">
        <h2 id="google-drive-h">Google Drive</h2>
        <span className={`pill ${ready ? 'ok' : ''}`}>{ready ? 'Ready' : 'Not set up'}</span>
      </div>
      <p className="small muted">
        Adds a <b>Choose from Google Drive</b> button on the Upload page: pick videos in Google&apos;s own window, and they
        upload like files from your computer. The studio may open only the files you pick. Free; set up once in the
        same Google Cloud project you made for YouTube (console.cloud.google.com).
      </p>
      {!ready && (
        <ol className="claude-steps">
          <li>
            <b>Switch on two Google APIs</b>
            <span className="small muted">APIs &amp; Services → <b>Library</b>: search each name, open it, press <b>Enable</b>.</span>
            <CopyLine text="Google Drive API" />
            <CopyLine text="Google Picker API" />
          </li>
          <li>
            <b>Let this site use your Google sign-in</b>
            <span className="small muted">APIs &amp; Services → <b>Credentials</b> → your <b>OAuth 2.0 Client</b> (the one for YouTube) → <b>Authorized JavaScript origins</b> → <b>Add URI</b>, paste this, then <b>Save</b>.</span>
            <CopyLine text={origin} />
          </li>
          <li>
            <b>Make a browser key</b>
            <span className="small muted"><b>Credentials</b> → <b>Create credentials</b> → <b>API key</b>. Open it: under <b>Website restrictions</b> add the line below, under <b>API restrictions</b> pick <b>Google Picker API</b>, then <b>Save</b>. Copy the key.</span>
            <CopyLine text={`${origin}/*`} />
          </li>
          <li>
            <b>Add the key in Vercel, then redeploy</b>
            <span className="small muted">Vercel → this project → <b>Settings → Environment Variables</b>: name below, value the key. Then <b>Deployments</b> → ⋯ → <b>Redeploy</b>.</span>
            <CopyLine text="GOOGLE_PICKER_KEY" />
          </li>
        </ol>
      )}
    </section>
  );
}
