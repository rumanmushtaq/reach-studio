// Opens the upload page (TikTok's, or Facebook's Create reel) for a video from Reach Studio, and hands that tab
// its job (the video link and caption) once the page is ready. Jobs live in session storage, so they survive the
// worker going to sleep.
const UPLOAD_URLS = {
  tiktok: 'https://www.tiktok.com/tiktokstudio/upload?from=reach-studio',
  facebook: 'https://www.facebook.com/reels/create/?from=reach-studio',
};
const key = (tabId) => `job:${tabId}`;

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === 'open-tiktok' && msg.job) {
    chrome.tabs.create({ url: UPLOAD_URLS[msg.job.site] ?? UPLOAD_URLS.tiktok }, (tab) => {
      if (tab?.id !== undefined) chrome.storage.session.set({ [key(tab.id)]: msg.job });
      reply({ ok: true });
    });
    return true; // answers once the tab is open
  }
  if (msg?.type === 'save-video' && typeof msg.url === 'string' && msg.url.startsWith('https://')) {
    // Save the video, so the owner can pick it with the site's own button (sites break when an extension adds it).
    // Once per video: posting it to TikTok and then Facebook reuses the file while it is still in Downloads.
    const filename = String(msg.filename || 'reach-video.mp4').replace(/[\\/:*?"<>|]+/g, '-');
    const saved = `saved:${msg.url}`;
    (async () => {
      const id = (await chrome.storage.local.get(saved))[saved];
      if (id !== undefined) {
        const [item] = await chrome.downloads.search({ id });
        if (item && item.exists !== false && item.state !== 'interrupted') {
          return reply({ id, reused: true, filename: item.filename.split(/[\\/]/).pop() || filename });
        }
      }
      chrome.downloads.download({ url: msg.url, filename, conflictAction: 'uniquify' }, async (newId) => {
        if (newId !== undefined) await chrome.storage.local.set({ [saved]: newId });
        reply({ id: newId ?? null, reused: false, filename });
      });
    })();
    return true;
  }
  if (msg?.type === 'claim-job' && sender.tab?.id !== undefined) {
    // The first frame of the tab that finds the upload form takes the job; nobody else gets it.
    // A fast page can ask before the job is saved, so look again for a few seconds.
    const k = key(sender.tab.id);
    (async () => {
      for (let i = 0; i < 15; i++) {
        const job = (await chrome.storage.session.get(k))[k];
        if (job) { await chrome.storage.session.remove(k); return reply({ job }); }
        await new Promise((r) => setTimeout(r, 200));
      }
      reply({ job: null });
    })();
    return true; // answers later
  }
  return false;
});

chrome.tabs.onRemoved.addListener((tabId) => { chrome.storage.session.remove(key(tabId)); });
