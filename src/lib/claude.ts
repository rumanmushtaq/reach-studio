import 'server-only';
import { seriesOf, type VideoBrief } from './seo';

// The SEO request for Claude. Claude runs through Claude Code, signed in with the owner's Claude account
// (scripts/claude-helper.mjs, on GitHub Actions or a laptop). The helper adds a list of the files it prepared
// from the whole video (frames, speech, YouTube searches). Claude researches the market on the web and
// answers in a fixed JSON shape that normaliseSeo() and ResearchSchema check.

const SEO_SHAPE = JSON.stringify({
  youtube: { title: '', description: '', tags: [''], hashtags: [''], thumbText: '', playlist: '' },
  facebook: { title: '', description: '', hashtags: [''], pinned: '' },
  instagram: { caption: '', hashtags: [''], pinned: '', coverText: '' },
  tiktok: { caption: '', hashtags: [''] },
  research: { searchTerms: [''], hashtags: [''], channels: [''], notes: '' },
}, null, 2);

export type SeoInput = VideoBrief & {
  durationSec: number | null;
  channel: string;
  niche: string;
  /** YouTube titles of the channel's latest videos, newest first, so the series keeps one name and pattern. */
  earlier?: string[];
};

/** What the request says about the series this video belongs to. */
function seriesBlock(v: SeoInput): string {
  const { series, episode } = seriesOf(v.name);
  const earlier = (v.earlier ?? []).slice(0, 12);
  const lines = [
    episode !== null
      ? `Series: ${series || 'take the series name from the earlier titles below'}. This is episode ${episode}.`
      : 'Series: the video name has no episode number. If the earlier titles show this is part of a series, follow it.',
  ];
  if (earlier.length) lines.push('Earlier YouTube titles on this channel, newest first:', ...earlier.map((t) => `- ${t}`));
  return lines.join('\n');
}

/** The request for Claude. The helper appends the list of files it prepared from the video. */
export function seoPrompt(v: SeoInput): string {
  const len = v.durationSec ? `${Math.floor(v.durationSec / 60)}:${String(Math.round(v.durationSec % 60)).padStart(2, '0')}` : 'unknown';
  return `You write search and discovery text (SEO) for one video on a kids' cartoon channel. It will be posted on YouTube, Facebook, Instagram Reels and TikTok. The goal is more views and more subscribers.

Channel name: ${v.channel || 'not given'}
Channel niche: ${v.niche || 'kids cartoons'}
Audience: children and their parents, mainly in Pakistan and India, plus Urdu and Hindi speakers worldwide.
Video name: ${v.name}
Creator's note about the story: ${v.note || 'none'}
Length: ${len} (minutes:seconds). Shape: ${v.shape === 'vertical' ? 'vertical 9:16 short' : 'horizontal 16:9'}.
${seriesBlock(v)}
Files prepared from the video are listed at the end of this request.

Step 1: understand the video. Read every frame and, when there is one, the transcript. Work out who is in it, where it happens, what happens from start to end, and the words someone would type to find it. The title, description and tags must describe what really happens in this video.

Step 2: research the market before writing. Use web search, and web fetch to read pages, about 5 to 8 times:
- What parents and kids search for right now for this kind of story, in Urdu, Hindi and English. Start from youtube-searches.txt when it is there, and check your own phrase ideas with the YouTube search suggestions link at the end of this request.
- The top kids' cartoon channels in this niche (Urdu and Hindi moral stories, rhymes, animated stories): the titles of their most viewed recent videos, and the tags and hashtags they use.
- Hashtags trending right now on YouTube Shorts, TikTok and Instagram Reels for kids' cartoons and for this story's topic.
- Any season, festival, holiday or event in Pakistan and India in the next two weeks that fits the story.
Use only real, current terms you found. Prefer phrases many people search where the top results are weak or old. Do not copy another channel's titles.

Step 3: write the text. Put the strongest search phrase in the YouTube title (in the hook or next to the series name) and in the first line of every description and caption. Use the trending hashtags that fit the story, mixed with a few broad ones (#kidscartoon, #urducartoon).

Series rules (a series grows only when every episode looks like part of the same show):
- Use one series name, spelled exactly the same in every title, description and playlist. Take it from the video name or the earlier titles. Never shorten it to just the main character's name, and never change its spelling.
- YouTube title pattern for an episode: "<story hook in Roman Urdu> | <series name> Ep <number> | Urdu Cartoon". Example: "Ghulo Ki Barish Wali Shararat 🐸 | Ghulo Aur Ammi Ki Chappal Ep 31 | Urdu Cartoon". The hook comes first because it makes people click; the series name and episode number come next so viewers find the next episode.
- Main characters stay the same in every episode: same names, same kind (a boy stays a boy, a cat stays a cat), same look. Take them from the creator's note and the earlier titles; describe only what the frames show.
- playlist: the series name, exactly. For a vertical short use the series name followed by " Shorts".
- The first line of the YouTube description names the series and the episode.

Search rules for a small, new channel:
- Broad phrases such as "urdu cartoon for kids" have millions of videos, so a new channel cannot rank for them. Put the series name and long, story-specific phrases first (for example "ammi ki chappal cartoon", "ghulo barish ka mendak"); keep broad phrases for the end of the tags.
- Tags and hashtags must be true. Do not use "subtitles" unless the video has subtitles, "toddler" or "baby" unless it is made for that age, or "full movie", "new 2026", "viral" or other bait.
- YouTube hashtags: the first one is the series as one word (for example #GhuloAurAmmiKiChappal), then the strongest story hashtag, then #UrduCartoon.
- For a horizontal video longer than 1 minute, add chapters to the YouTube description: each on its own line as "m:ss Title", the first at 0:00, at least 3 chapters, each at least 10 seconds long, with times taken from the frames and transcript.
- For a vertical short cut from an episode, end the YouTube description with one line telling viewers the full episode is on the channel (no link: the studio adds links).

Language rules:
- Titles mix Roman Urdu and English. An episode follows the series title pattern above. A video outside a series looks like "Leo ka Jadui Chiragh | Leo and the Magic Lamp | Urdu Cartoon for Kids".
- Descriptions and captions: the first two lines are a hook in Roman Urdu and English that makes a parent want to press play. Then a short summary. End with one line in Urdu script.
- Family safe. No false promises in titles. No links and no "subscribe" or "press the bell" line: the studio adds both itself.

Limits:
- YouTube title at most 100 characters; the most important words in the first 60, because phones cut the rest. YouTube hashtags: exactly 3.
- YouTube tags: 15 to 25 tags, under 450 characters in total. Order them: first the exact main search phrase, then phrases about this story (characters, topic, what happens), then broader niche phrases. Mix Roman Urdu, English and two or three in Urdu script. Prefer phrases people really type into YouTube (from youtube-searches.txt or the suggestions link). Every tag must be true to the video: no other channels' names, no unrelated popular words, no misspelled copies of the same tag.
- Facebook hashtags: 3 to 5. Instagram hashtags: 20 to 30. TikTok hashtags: 3 to 5. Every hashtag starts with # and has no spaces.
- Captions and descriptions under 2000 characters.
- thumbText and coverText: at most 4 big words.
- playlist: a short playlist name this video belongs in.
- facebook.pinned and instagram.pinned: a friendly first comment that invites parents and kids to comment. YouTube turns comments off on kids' videos, so YouTube has none.
- research: what you found. searchTerms: up to 15 phrases people search right now, strongest first. hashtags: up to 20 trending hashtags. channels: the channels you compared with. notes: 2 to 4 sentences on what works in this niche right now and why you chose this title.

Answer with only one JSON object, no other text, in exactly this shape (every field is a string or a list of strings):
${SEO_SHAPE}`;
}
