'use client';

// Uploads and posts happen when the job runner is called. Supabase's database timer (pg_cron, see db-timer.ts)
// calls it every 5 minutes; GitHub Actions (tick.yml) and opening the studio are backups. This card says whether
// posts are on time.

export function JobRunnerCard({ late }: { late: number }) {
  return (
    <section className="card claude-card" id="jobs" aria-labelledby="jobs-h">
      <div className="row-between">
        <h2 id="jobs-h">Job runner</h2>
        <span className={`pill ${late ? '' : 'ok'}`}>{late ? `${late} late` : 'On time'}</span>
      </div>
      <p className="small muted">
        Uploads each video and posts it at its slot. Your Supabase database calls it every 5 minutes, day and night,
        so posts go out with your laptop off and the studio closed. Nothing to set up.
      </p>
      {late > 0 && (
        <p className="small muted">
          <b>Posts are late?</b> Open this page again in a minute: opening the studio also runs due work. If they stay
          late, ask Claude to check the database timer.
        </p>
      )}
    </section>
  );
}
