import { describe, expect, it } from 'vitest';
import { fitTags, normaliseSeo, seriesOf, subscribeLink, withLinksAndTags } from './seo';

describe('seriesOf', () => {
  it.each([
    ['Ghulo Aur Ammi Ki Chappal Ep 31 - Barish Ka Mendak', 'Ghulo Aur Ammi Ki Chappal', 31],
    ['Ghulo Aur Ammi Ki Chappal | EP 02 | Khaali Dabba', 'Ghulo Aur Ammi Ki Chappal', 2],
    ['ep031-barish-ka-mendak', '', 31],
    ['Alu Part 12 Grand Finale', 'Alu', 12],
    ['Ghulo_Episode_007', 'Ghulo', 7],
  ])('reads %s', (name, series, episode) => {
    expect(seriesOf(name)).toEqual({ series, episode });
  });

  it('finds no episode in a plain name', () => {
    expect(seriesOf('Leo and the Magic Lamp')).toEqual({ series: '', episode: null });
    expect(seriesOf('Deep Sleep Story')).toEqual({ series: '', episode: null });
  });
});

describe('fitTags', () => {
  it('drops repeats that differ only in case or spaces', () => {
    expect(fitTags(['Urdu Cartoon', 'urdu  cartoon', 'ghulo', 'GHULO'])).toEqual(['Urdu Cartoon', 'ghulo']);
  });

  it('stays within YouTube\'s 500 characters, counting commas and quotes', () => {
    const tags = fitTags(Array.from({ length: 60 }, (_, i) => `ghulo story phrase ${i}`));
    const used = tags.reduce((n, t, i) => n + t.length + (i ? 1 : 0) + (t.includes(' ') ? 2 : 0), 0);
    expect(used).toBeLessThanOrEqual(500);
    expect(tags.length).toBeGreaterThan(15);
  });
});

describe('normaliseSeo', () => {
  it('keeps at most 3 YouTube hashtags, without repeats', () => {
    const seo = normaliseSeo({ youtube: { hashtags: ['#Ghulo', '#ghulo', 'UrduCartoon', '#Barish', '#Extra'] } }, { name: 'Ghulo Ep 1', note: '', shape: 'horizontal' });
    expect(seo.youtube.hashtags).toEqual(['#Ghulo', '#UrduCartoon', '#Barish']);
  });
});

describe('subscribe ask', () => {
  it('turns the channel link into one that opens the Subscribe box', () => {
    expect(subscribeLink('https://www.youtube.com/@DailyClipViralMoment')).toBe('https://www.youtube.com/@DailyClipViralMoment?sub_confirmation=1');
    expect(subscribeLink('not a link')).toBe('');
  });

  it('puts the subscribe and bell ask between the description and the links', () => {
    const text = withLinksAndTags('Story.', ['#Ghulo'], { youtube: 'https://www.youtube.com/@ghulo' }, 'youtube');
    expect(text.split('\n\n')).toEqual([
      'Story.',
      expect.stringContaining('bell'),
      '▶ YouTube: https://www.youtube.com/@ghulo',
      '#Ghulo',
    ]);
    expect(text).toContain('👉 Subscribe: https://www.youtube.com/@ghulo?sub_confirmation=1');
    expect(withLinksAndTags('Story.', [], {}, 'facebook')).toContain('Page follow karein');
  });
});
