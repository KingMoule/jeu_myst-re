// R2-live (docs/design/r2-live.md §2, §8): what the shared realm does not offer yet, in its own words.
/** A line of talk about something closed on the realm, or about the solo map's lands, is not said there (a Glowfin Feast is a dish). */
export const CLOSED_TALK = /\brifts?\b|caravan|\bmoot\b|\bdelv|\bstairs?\b|festival|(?<!glowfin )\bfeast|\bcoloss(?:us|i)|\bboss(?:es)?\b|\bteam(?:ing)? up\b|stockade|scorchwell|\braids?\b|(?<!ashen )\braiders\b|granary|mirefen|greenwood|frost wastes|\bparty\b|\blfg\b/i;
export const CLOSED_PARTY = 'The adventurers of this realm keep to their own errands for now.';
export const CLOSED_PROFILE = 'You know them only by sight so far.';
export const CLOSED_ECON = 'The realm\'s bookkeepers have not opened their ledgers yet.';

/**
 * S3.5b: what opens on the shared realm by one switch. `croft`: the plot of ground is on the map, so every croft op works there
 * (docs/design/server-s3.md "Build plan S3.5b"). Closed: no plot, every croft op answers `range`, the map is as it was, and the
 * crofts players have stay whole in their documents. Read as a map is made (server and page alike, from the same build); only a
 * test may flip it, before it makes a world.
 * `party`: adventurers go out with players (docs/design/realm-parties.md; read by realm/folk.ts `startFolk`). Closed until its last
 * ticket (wave 4): nobody is offered, nothing is said, no message of the realm names it.
 */
export const REALM_OPEN = { croft: true, party: false };
