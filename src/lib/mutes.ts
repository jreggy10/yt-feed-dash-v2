// Hiding shows: you pick a phrase ("House of the Dragon"), and any video whose
// title contains it as whole words is hidden. guessShow() pre-fills that phrase
// from a reaction-video title; the user can always edit it before saving.

/** lowercase, apostrophes dropped, other punctuation → spaces, collapsed */
export function normalise(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents: Cañon → Canon
    .toLowerCase()
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** The first phrase that hides this title, or null. Phrases are matched as whole words. */
export function matchingPhrase(title: string, phrases: Iterable<string>): string | null {
  const t = ` ${normalise(title)} `;
  for (const p of phrases) {
    const n = normalise(p);
    if (n && t.includes(` ${n} `)) return p;
  }
  return null;
}

// Episode markers: S1E6, S18 E8, S4 Ep 7, 7x9, Season 3, Episode 8, Ep 12
const EPISODE = /\b(?:S\d{1,2}\s*E(?:p\.?)?\s*\d+|S\d{1,2}\b|\d{1,2}x\d{1,3}|Season\s+\d+|Episodes?\s+\d+|Eps?\.?\s*\d+)/i;
const YEAR = /\((?:19|20)\d{2}\)/;
const REACTION = /\b(?:movie\s+|group\s+|first[\s-]time\s+)?react(?:ion|s)?\b/i;
const SEPARATORS = /\s*(?:\||–|—|\s-\s)\s*/;
const QUOTED = /[“"][^”"]*[”"]/g;
const FILLER = /\b(?:group|first[\s-]time(?:\s+watch(?:ing)?)?|movie|full\s+season|binge\s+watch|review|commentary|(?:final\s+|official\s+)?trailer)\b/gi;
const LEAD_IN = /^(?:we\s+)?(?:finally\s+)?watch(?:ed|ing)\s+/i;
const SEQUEL_PART = /^(?:part|vol\.?|chapter)\s+\w+/i;
const SMALL_WORDS = new Set(['a', 'an', 'and', 'of', 'the', 'in', 'on', 'for', 'to', 'at', 'or', 'vs']);

function titleCase(s: string): string {
  // capitalise each word and each part of a hyphenated word (Spider-Man, Half-Blood);
  // small words stay lower unless they start the title or follow a colon
  return s.toLowerCase().replace(/[a-z0-9]+/g, (w, i: number, all: string) => {
    const prev = all.slice(0, i).trimEnd();
    const lower = i > 0 && SMALL_WORDS.has(w) && !prev.endsWith(':') && !prev.endsWith('-');
    return lower ? w : w[0]!.toUpperCase() + w.slice(1);
  });
}

function clean(raw: string): string {
  let s = raw.replace(QUOTED, ' ').replace(YEAR, ' ').replace(/\*/g, ' ');
  const r = REACTION.exec(s);
  if (r) s = s.slice(0, r.index); // anything after "reaction" is commentary
  // a run-on title: keep the last sentence ("...WEDDING DAY!!! BRIDGERTON" → "BRIDGERTON")
  s = s.split(/[!?]+|\.{2,}|…/).map((x) => x.trim()).filter(Boolean).pop() ?? '';
  s = s.trim().replace(LEAD_IN, '').replace(FILLER, ' ').replace(/\bw\/.*$/i, ' ');
  s = s.replace(/\s+/g, ' ').replace(/^[\s,:;&-]+|[\s,:;&-]+$/g, '');
  return /[a-z]/.test(s) ? s : titleCase(s);
}

/** Best guess at the show or movie a reaction video is about; '' when nothing fits. */
export function guessShow(title: string): string {
  const segs = title.split(SEPARATORS).map((s) => s.trim()).filter(Boolean);
  // The marker's own segment holds the name before it; when the marker opens its
  // segment ("The Sopranos - 6x18 ..."), the name is the segment before.
  const before = (re: RegExp): string => {
    for (let i = 0; i < segs.length; i++) {
      const m = re.exec(segs[i]!);
      if (!m) continue;
      const head = m.index > 0 ? clean(segs[i]!.slice(0, m.index)) : '';
      // "MOCKINGJAY - PART 2 (2015)": the dash split the title; rejoin it
      if (head && SEQUEL_PART.test(head) && i > 0) return clean(`${segs[i - 1]} - ${segs[i]!.slice(0, m.index)}`);
      if (head) return head;
      if (m.index === 0 && i > 0) {
        const prev = clean(segs[i - 1]!);
        if (prev) return prev;
      }
    }
    return '';
  };
  const starred = /\*([^*]{2,60})\*/.exec(title); // *No Country for Old Men*
  return before(EPISODE) || before(YEAR) || before(REACTION) || (starred ? clean(starred[1]!) : '');
}
