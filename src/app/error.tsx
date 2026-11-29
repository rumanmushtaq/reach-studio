'use client';

import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { startTransition, useEffect, useState } from 'react';

// When a studio page fails on the server (usually the database pooler not answering for a moment), show a
// calm message and load the page again by itself, instead of Next.js's bare "Application error" screen.
// Two quick tries by itself; after that the owner presses Try again. Errors more than a minute apart count fresh.
const AUTO_TRIES = 2;
const tries = { n: 0, at: 0 };

export default function StudioError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const [trying, setTrying] = useState(false);
  const [auto, setAuto] = useState(false);
  const again = () => {
    setTrying(true);
    startTransition(() => { router.refresh(); reset(); });
  };

  useEffect(() => {
    console.error(error);
    setTrying(false); // a try that failed again lands here with the new error
    const now = Date.now();
    if (now - tries.at > 60_000) tries.n = 0;
    if (tries.n >= AUTO_TRIES) return;
    tries.n++;
    tries.at = now;
    setAuto(true);
    const t = setTimeout(again, 2000 * tries.n);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  return (
    <main className="page">
      <section className="empty-hero" role="alert">
        <span className="empty-icon"><RefreshCw size={28} aria-hidden /></span>
        <h2>The studio could not load this page</h2>
        <p className="muted">
          The server hit a problem, most often the database being slow for a moment. {auto && !trying ? 'Loading it again in a moment…' : 'Press Try again.'}
        </p>
        <button type="button" className="btn primary" onClick={again} disabled={trying}>{trying ? 'Loading…' : 'Try again'}</button>
        {error.digest && <span className="small muted mono">Error code {error.digest}</span>}
      </section>
    </main>
  );
}
