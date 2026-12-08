import { beforeEach, describe, expect, it } from 'vitest';
import { prefsToQuery, readPrefs } from './prefs';

describe('filters in the URL', () => {
  beforeEach(() => localStorage.clear());

  it('reads valid params and ignores junk', () => {
    expect(readPrefs('?topic=news&dur=long&view=picks&q=claude')).toEqual(
      { search: 'claude', topic: 'news', duration: 'long', view: 'picks' });
    expect(readPrefs('?topic=nope&dur=forever')).toEqual(
      { search: '', topic: 'all', duration: 'any', view: 'channels' });
  });
  it('falls back to what this device stored', () => {
    localStorage.setItem('ytfeed.topic.v1', JSON.stringify('tutorial'));
    expect(readPrefs('').topic).toBe('tutorial');
    expect(readPrefs('?topic=demo').topic).toBe('demo'); // the URL wins
  });
  it('a URL with filters is the whole truth: missing ones are defaults (back/forward bug)', () => {
    localStorage.setItem('ytfeed.duration.v2', JSON.stringify('long'));
    expect(readPrefs('?topic=entertainment').duration).toBe('any');
    expect(readPrefs('').duration).toBe('long');
  });
  it('writes only non-defaults', () => {
    expect(prefsToQuery({ search: '', topic: 'all', duration: 'any', view: 'channels' })).toBe('');
    expect(prefsToQuery({ search: 'a b', topic: 'news', duration: 'any', view: 'picks' })).toBe('?q=a+b&topic=news&view=picks');
  });
});
