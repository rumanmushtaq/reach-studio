'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { deleteVideo } from '@/app/actions';
import { api, keys } from '@/lib/api';
import { put, readVideo, titleFromFile } from '@/lib/browser-video';
import { driveFile, pickDriveVideos, type DriveSetup } from '@/lib/google-drive';
import { formatSlot, formatTime, slotProblem } from '@/lib/slots';
import { SlotPicker, type Taken } from './SlotPicker';
import { Icon, useToast } from './ui';

type Mode = 'next' | 'tonight' | 'weekend' | 'pick';
type Stage = 'read' | 'upload' | 'seo' | 'booked' | 'failed';
type Job = {
  key: number; name: string; size: number; thumb?: string; vertical: boolean;
  stage: Stage; progress: number; detail?: string; error?: string; id?: string; slotAt?: number | null; abort?: () => void;
};

const STEPS: { stage: Stage; label: string }[] = [
  { stage: 'read', label: 'Read' }, { stage: 'upload', label: 'Uploaded' }, { stage: 'seo', label: 'SEO' }, { stage: 'booked', label: 'Booked' },
];
const ORDER: Stage[] = ['read', 'upload', 'seo', 'booked'];

export function UploadView({ nextFree, tonight, weekend, taken, now, preset, maxBytes, drive }: {
  nextFree: number[]; tonight: number | null; weekend: number[]; taken: Taken[]; now: number; preset: number | null; maxBytes: number | null;
  drive: DriveSetup | null; // set when Google Drive is set up (Settings → Google Drive)
}) {
  const router = useRouter();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  // The "when" choice, picked time and note are form values (react-hook-form); jobs are upload progress.
  const form = useForm<{ mode: Mode; picked: number | null; note: string }>({
    defaultValues: { mode: preset ? 'pick' : 'next', picked: preset ?? nextFree[0] ?? null, note: '' },
  });
  const mode = useWatch({ control: form.control, name: 'mode' });
  const [over, setOver] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const seq = useRef(0);

  const update = (key: number, patch: Partial<Job>) => setJobs((l) => l.map((j) => (j.key === key ? { ...j, ...patch } : j)));

  const startUpload = useMutation({ mutationFn: api.startUpload });
  const finishUpload = useMutation({ mutationFn: api.finishUpload });
  const removeVideo = useMutation({ mutationFn: deleteVideo });

  // From Google Drive: pick in Google's pop-up, download here, then the same upload as files from the computer.
  const [fromDrive, setFromDrive] = useState<string | null>(null); // what is being fetched, for the button
  const pickFromDrive = useMutation({
    mutationFn: async () => {
      const { docs, token } = await pickDriveVideos(drive!);
      const big = maxBytes ? docs.filter((d) => Number(d.sizeBytes ?? 0) > maxBytes) : [];
      if (big.length) toast(`Over ${maxBytes! / 1024 ** 2} MB, so not added: ${big.map((d) => d.name).join(', ')}. Export smaller (e.g. 720p) and add again.`);
      const files: File[] = [];
      for (const doc of docs.filter((d) => !big.includes(d))) {
        files.push(await driveFile(doc, token, (p) => setFromDrive(`Getting ${doc.name} from Drive · ${Math.round(p * 100)}%`)));
      }
      return files;
    },
    onSuccess: (files) => { if (files.length) void add(files); },
    onError: (e) => toast(e instanceof Error ? e.message : 'Could not get the video from Google Drive'),
    onSettled: () => setFromDrive(null),
  });

  function slotsFor(count: number, mode: Mode, picked: number | null): (number | null)[] {
    if (mode === 'tonight') return [tonight, ...Array(count - 1).fill(null)];
    if (mode === 'pick') return [picked, ...Array(count - 1).fill(null)];
    if (mode === 'weekend') return Array.from({ length: count }, (_, i) => weekend[i] ?? null);
    return Array(count).fill(null);
  }

  async function add(files: File[]) {
    const all = files.filter((f) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name));
    if (!all.length) return toast('Choose a video file: mp4, mov or webm.');
    const vids = maxBytes ? all.filter((f) => f.size <= maxBytes) : all;
    if (vids.length < all.length) {
      const big = all.filter((f) => !vids.includes(f)).map((f) => f.name).join(', ');
      toast(`Over ${maxBytes! / 1024 ** 2} MB, so not added: ${big}. Export smaller (e.g. 720p) and add again.`);
      if (!vids.length) return;
    }
    const { mode, picked, note } = form.getValues();
    if (mode === 'pick') {
      const problem = slotProblem(picked, taken, Date.now());
      if (problem) return toast(problem);
    }
    const slots = slotsFor(vids.length, mode, picked);
    const text = vids.length === 1 ? note.trim().slice(0, 500) : '';
    form.setValue('note', '');
    const made = vids.map((f) => ({ key: ++seq.current, file: f }));
    setJobs((l) => [...made.map(({ key, file }) => ({ key, name: titleFromFile(file.name), size: file.size, vertical: false, stage: 'read' as Stage, progress: 0 })), ...l]);

    // One after another, so slots are booked in the order the videos were added.
    for (const [i, { key, file }] of made.entries()) {
      try {
        const meta = await readVideo(file, (s) => update(key, { detail: s.text, progress: s.progress }));
        update(key, { vertical: !!(meta.width && meta.height && meta.height > meta.width), thumb: meta.thumb ? URL.createObjectURL(meta.thumb) : undefined, stage: 'upload', progress: 0, detail: 'Getting an upload link' });
        const links = await startUpload.mutateAsync({
          name: titleFromFile(file.name), note: text, fileName: file.name, size: file.size, mime: file.type || 'video/mp4',
          duration: meta.duration, width: meta.width, height: meta.height, frames: meta.frames.length, slotAt: slots[i],
        });
        const mb = (n: number) => (n / 1024 ** 2).toFixed(1);
        const started = Date.now();
        const upload = put(links.video, file, file.type || 'video/mp4', (p) => {
          const sent = p * file.size;
          const secs = (Date.now() - started) / 1000;
          const speed = secs > 1 ? sent / secs : 0;
          const left = speed ? Math.max(0, (file.size - sent) / speed) : 0;
          update(key, { progress: p, detail: `${mb(sent)} of ${mb(file.size)} MB${speed ? ` · ${mb(speed)} MB/s · about ${left < 60 ? `${Math.ceil(left)} s` : `${Math.ceil(left / 60)} min`} left` : ''}` });
        });
        update(key, { id: links.id, abort: upload.abort });
        await upload.done;
        update(key, { progress: 1, detail: `Sending ${meta.frames.length} frames${meta.thumb ? ' and the thumbnail' : ''} for Claude` });
        await Promise.all([
          ...meta.frames.map((f, n) => put(links.frames[n], f, 'image/jpeg').done),
          ...(links.thumb && meta.thumb ? [put(links.thumb, meta.thumb, 'image/jpeg').done] : []),
        ]);
        update(key, { detail: 'Saving the video in the studio' });
        await finishUpload.mutateAsync(links.id);
        update(key, { stage: 'seo', progress: 1, abort: undefined, detail: 'Writing the title, description and tags for each platform, then booking a slot' });
        router.refresh();
      } catch (err) {
        update(key, { stage: 'failed', error: (err as Error).message, abort: undefined });
      }
    }
    form.setValue('mode', 'next');
  }

  async function cancel(j: Job) {
    j.abort?.();
    if (j.id) await removeVideo.mutateAsync(j.id);
    setJobs((l) => l.filter((x) => x.key !== j.key));
    toast('Upload cancelled');
    router.refresh();
  }

  const ready = jobs.filter((j) => j.stage === 'booked').length;
  const uploading = jobs.some((j) => j.stage === 'read' || j.stage === 'upload');

  return (
    <>
      <header className="head">
        <h1>Add videos</h1>
        <Link className="btn" href="/">Done</Link>
      </header>

      <button
        className={`drop ${over ? 'over' : ''}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }}
      >
        <span className="icon"><Icon name="upload" size={28} stroke={2.4} /></span>
        <b>Drop cartoons here, or choose from your computer</b>
        <span className="small muted">mp4, mov or webm · {maxBytes ? `up to ${maxBytes / 1024 ** 2} MB each` : 'any size'} · several at once</span>
      </button>
      <input ref={input} type="file" accept="video/*" multiple hidden onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} />
      <div className="drive-row">
        <span className="small muted">Or</span>
        {drive
          ? <button type="button" className="btn" disabled={pickFromDrive.isPending} onClick={() => pickFromDrive.mutate()}>
              {pickFromDrive.isPending ? fromDrive ?? 'Opening Google Drive…' : 'Choose from Google Drive'}
            </button>
          : <Link className="btn" href="/settings#google-drive">Set up Google Drive</Link>}
      </div>

      <section className="card" aria-labelledby="when">
        <h2 id="when" className="label">When should they go live?</h2>
        <div className="choices" role="radiogroup" aria-labelledby="when">
          <label className="choice"><input type="radio" value="next" {...form.register('mode')} />
            Next free slots<small>{nextFree.length ? nextFree.slice(0, 2).map(formatSlot).join(', then ') : 'add a daily time in Settings'}</small></label>
          <label className="choice"><input type="radio" value="tonight" disabled={!tonight} {...form.register('mode')} />
            Tonight<small>{tonight ? `${formatTime(tonight)} is free` : 'no free time left'}</small></label>
          <label className="choice"><input type="radio" value="weekend" disabled={!weekend.length} {...form.register('mode')} />
            This weekend<small>{weekend.length ? `${weekend.length} free: ${formatSlot(weekend[0])}…` : 'no free slots'}</small></label>
          <label className="choice"><input type="radio" value="pick" {...form.register('mode', { onChange: () => { if (!form.getValues('picked')) form.setValue('picked', nextFree[0] ?? null); } })} />
            Pick date and time<small>any quarter hour</small></label>
        </div>
        {mode === 'pick' && <Controller control={form.control} name="picked" render={({ field }) => (
          <SlotPicker value={field.value} onChange={field.onChange} taken={taken} now={now} idPrefix="add" />
        )} />}
        {mode !== 'next' && <p className="small muted">Adding several videos? {mode === 'weekend' ? 'They fill the weekend slots in order; any extra take' : 'The first takes this time; the rest take'} the next free slots.</p>}
        <div className="field">
          <label htmlFor="note">What happens in it? <span className="muted" style={{ fontWeight: 400 }}>Optional, for one video. Helps Claude write a better title.</span></label>
          <input id="note" className="input" maxLength={500} {...form.register('note')} placeholder="Leo finds a magic lamp in the old bazaar" />
        </div>
      </section>

      {jobs.length > 0 && (
        <section aria-labelledby="prog" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 id="prog" className="label">{jobs.length} video{jobs.length > 1 ? 's' : ''} · {ready} ready</h2>
          {jobs.map((j) => (
            <JobCard key={j.key} job={j} onBooked={(slotAt) => update(j.key, { stage: 'booked', slotAt })}
              onCancel={() => void cancel(j)} onDismiss={() => setJobs((l) => l.filter((x) => x.key !== j.key))} />
          ))}
          <p className="small muted">{uploading ? 'Keep this page open until uploads reach 100%.' : 'You can leave this page: SEO and booking finish on the server.'}</p>
        </section>
      )}
    </>
  );
}

/** One added video and its steps. While Claude's draft and the booking finish, it polls the video's state. */
function JobCard({ job: j, onBooked, onCancel, onDismiss }: { job: Job; onBooked: (slotAt: number) => void; onCancel: () => void; onDismiss: () => void }) {
  const state = useQuery({
    queryKey: keys.videoState(j.id ?? ''),
    queryFn: () => api.videoState(j.id!),
    enabled: j.stage === 'seo' && !!j.id,
    refetchInterval: 3000,
    staleTime: 0,
  });
  const booked = state.data?.seoState === 'ready' && state.data.slotAt ? state.data.slotAt : null;
  useEffect(() => { if (booked && j.stage === 'seo') onBooked(booked); }, [booked, j.stage, onBooked]);

  const at = ORDER.indexOf(j.stage);
  return (
    <article className="job">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {j.thumb ? <img className={`thumb${j.vertical ? ' vert' : ''}`} src={j.thumb} alt="" /> : <span className="thumb" aria-hidden="true" />}
      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <b>{j.name} <span className="muted small" style={{ fontWeight: 400 }}>· {j.size >= 1024 ** 2 ? `${(j.size / 1024 ** 2).toFixed(0)} MB` : `${Math.max(1, Math.round(j.size / 1024))} KB`}</span></b>
        {j.stage === 'failed' ? <span className="err" role="alert">{j.error}</span> : (
          <ol className="steps" aria-label="Progress">
            {STEPS.map((s, i) => {
              const cls = i < at || j.stage === 'booked' ? 'done' : i === at ? `now${s.stage === 'seo' ? ' seo' : ''}` : '';
              const pct = `${Math.round(j.progress * 100)}%`;
              const label = i === at && s.stage === 'upload' ? `Uploading ${pct}` : i === at && s.stage === 'seo' ? 'Writing SEO…' : i === at && s.stage === 'read' ? `Reading ${pct}` : s.label;
              return (
                <li key={s.stage} className={cls}>
                  <span className="bar"><span style={i === at && (s.stage === 'upload' || s.stage === 'read') ? { width: `${Math.max(3, j.progress * 100)}%` } : undefined} /></span>{label}
                </li>
              );
            })}
          </ol>
        )}
        {j.stage !== 'failed' && j.stage !== 'booked' && j.detail && <span className="job-detail" aria-live="polite">{j.detail}</span>}
      </div>
      {j.stage === 'booked' && j.id ? (
        <Link href={`/videos/${j.id}`} style={{ textAlign: 'right', textDecoration: 'none' }}><b className="mono" style={{ display: 'block', color: 'var(--ink)' }}>{formatSlot(j.slotAt)}</b><span style={{ fontWeight: 700 }}>Open</span></Link>
      ) : j.stage === 'read' || j.stage === 'upload' ? (
        <button className="btn sm" onClick={onCancel}>Cancel</button>
      ) : j.stage === 'seo' ? <span className="mono small muted">a few seconds</span> : (
        <button className="btn sm" onClick={onDismiss}>Dismiss</button>
      )}
    </article>
  );
}
