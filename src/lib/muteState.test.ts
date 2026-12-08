import { describe, expect, it } from 'vitest';
import { latestBy } from './siteData';
import { activePhrases, confirmMute, emptyMutes, mergeMutes, muteKeyOf, pendingMutes, setMute, type MuteData } from './muteState';
import type { LogRecord } from './siteData';

const rec = (phrase: string, state: 'on' | 'off', at: string): LogRecord<MuteData> => ({ createdAt: at, data: { phrase, state } });
const replay = (...rs: LogRecord<MuteData>[]) => latestBy(rs, muteKeyOf);

describe('hidden-show state', () => {
  it('a new hide is pending until the log confirms it', () => {
    const s = setMute(emptyMutes(), 'House of the Dragon', true, 'now');
    expect(activePhrases(s)).toEqual(['House of the Dragon']);
    expect(pendingMutes(s)).toEqual(['house of the dragon']);
    expect(pendingMutes(confirmMute(s, 'House of the Dragon', true))).toEqual([]);
  });
  it('phrases differing only in case/punctuation are one entry', () => {
    const s = setMute(setMute(emptyMutes(), "It's Always Sunny", true, 'a'), 'its always sunny', false, 'b');
    expect(activePhrases(s)).toEqual([]);
  });
  it('replaying the log picks up other devices, newest record wins', () => {
    const s = mergeMutes(emptyMutes(), replay(
      rec('Carrie', 'on', '2026-01-01T00:00:00Z'),
      rec('carrie', 'off', '2026-01-02T00:00:00Z'),
      rec('Dexter', 'on', '2026-01-01T00:00:00Z'),
    ));
    expect(activePhrases(s)).toEqual(['Dexter']);
    expect(pendingMutes(s)).toEqual([]);
  });
  it('an unpushed local change survives a replay', () => {
    const local = setMute(emptyMutes(), 'Dexter', false, 'now'); // unhid here, offline
    const s = mergeMutes({ ...local, server: { dexter: true } }, replay(rec('Dexter', 'on', '2026-01-01T00:00:00Z')));
    expect(activePhrases(s)).toEqual([]);
    expect(pendingMutes(s)).toEqual(['dexter']);
  });
});
