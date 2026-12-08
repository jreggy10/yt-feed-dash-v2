import { describe, expect, it } from 'vitest';
import { guessShow, matchingPhrase, normalise } from './mutes';

// Real titles from the feed, one per channel format.
const CASES: [string, string][] = [
  ['THE GANG CAN\'T BELIEVE WHO DEE IS DATING! | It\'s Always Sunny 3x9 Reaction', 'It\'s Always Sunny'],
  ['Mac and Dennis Tear Their ACLs | It\'s Always Sunny S18 E8 REACTION', 'It\'s Always Sunny'],
  ['Two Words - Carrie S1E6 “Home Economics” (REACTION)', 'Carrie'],
  ['Foreign Language | Carrie Ep 2 Reaction', 'Carrie'],
  ['HOUSE OF THE DRAGON SEASON 3 EPISODE 8 | REACTION', 'House of the Dragon'],
  ['Dexter Is a RAT In a CAGE! | Dexter 7x7 Reaction', 'Dexter'],
  ['Season Finale | Reacher S4 Ep 8 Reaction', 'Reacher'],
  ['REACHER Season 4 Episodes 4x1 & 4x2 Reaction! | First Time Watch! | Alan Ritchson', 'Reacher'],
  ['Community "Advanced Criminal Law" Season 1 Episode 5 REACTION', 'Community'],
  ['What Could Go Wrong Without Homework? | Abbott Elementary 5x17 Reaction', 'Abbott Elementary'],
  ['Abbott Elementary 5x16 Reaction | "Campaign"', 'Abbott Elementary'],
  ['GAME OF THRONES GROUP REACTION w/ FIRST TIME WATCHERS 4X4', 'Game of Thrones'],
  ['SHE CAUGHT HIM CHEATING...ON WEDDING DAY!!! BRIDGERTON 2X6 FIRST TIME REACTION!!!', 'Bridgerton'],
  ['"I can\'t believe this is how it happens..." | The Sopranos - 6x18 Kennedy and Heidi | Group Reaction', 'The Sopranos'],
  ['GIRLFRIENDS (2003) Season 4 Eps 1-4 REACTION! | Tracee Ellis Ross', 'Girlfriends'],
  ['Third Stage Finish Line: Cañon City | JJBA Steel Ball Run Ep 12 Reaction', 'JJBA Steel Ball Run'],
  ['OUR BRAINS HURT!! 😭 | Andor 2x4, 5 & 6 Reaction', 'Andor'],
  ['Percy Jackson and the Olympians Season 3 Episodes 5 & 6 Reaction', 'Percy Jackson and the Olympians'],
  ['Detectable Movement! - Monster House (2006) (Movie Reaction)', 'Monster House'],
  ['SE7EN (1995) | Movie Reaction', 'Se7en'],
  ['Alien | Movie Reaction', 'Alien'],
  ['A Pegasus Sighting Turns Into Absolute Chaos | Key & Peele - Reaction', 'Key & Peele'],
  ['The Most UNEXPECTED Pirate Song Ever! | Key & Peele Reaction', 'Key & Peele'],
  ['THE HUNGER GAMES: MOCKINGJAY - PART 2 (2015) Movie Reaction! | First Time Watch!', 'The Hunger Games: Mockingjay - Part 2'],
  ['SPIDER-MAN: BEYOND THE SPIDER-VERSE TRAILER REACTION – MILES VS. MILES?!', 'Spider-Man: Beyond the Spider-Verse'],
  ['AVENGERS DOOMSDAY FINAL TRAILER REACTION!', 'Avengers Doomsday'],
  ['We FINALLY watched ALIEN VS. PREDATOR (2004) MOVIE REACTION/ COMMENTARY!!!', 'Alien vs. Predator'],
  ['WTF DID WE JUST WATCH?! *No Country for Old Men* First Time Watching', 'No Country for Old Men'],
  ['BATMAN: THE LONG HALLOWEEN, PART TWO (2021) Reaction | Jensen Ackles', 'Batman: The Long Halloween, Part Two'],
];

describe('guessShow', () => {
  it.each(CASES)('%s → %s', (title, show) => {
    expect(guessShow(title)).toBe(show);
  });
  it('returns empty when there is nothing to go on', () => {
    expect(guessShow('Claude Did The IMPOSSIBLE')).toBe('');
  });
});

describe('matchingPhrase', () => {
  it('matches whole words, ignoring case and punctuation', () => {
    expect(matchingPhrase('HOUSE OF THE DRAGON SEASON 3 EPISODE 8 | REACTION', ['house of the dragon'])).toBe('house of the dragon');
    expect(matchingPhrase('Mac and Dennis | It’s Always Sunny S18 E8', ["It's Always Sunny"])).toBe("It's Always Sunny");
    expect(matchingPhrase('Third Stage | Cañon City', ['canon city'])).toBe('canon city');
  });
  it('does not match inside other words', () => {
    expect(matchingPhrase('Carriers of the Future', ['Carrie'])).toBeNull();
    expect(matchingPhrase('Alien | Movie Reaction', ['Ali'])).toBeNull();
  });
  it('normalises', () => expect(normalise('  Key & Peele! ')).toBe('key peele'));
});
