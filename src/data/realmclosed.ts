// R2-live (docs/design/r2-live.md §2, §8): what the shared realm does not offer yet, in its own words.
/** A line of talk about something closed on the realm, or about the solo map's lands, is not said there (a Glowfin Feast is a dish). */
export const CLOSED_TALK = /\brifts?\b|caravan|\bmoot\b|\bdelv|\bstairs?\b|festival|(?<!glowfin )\bfeast|\bcoloss(?:us|i)|\bboss(?:es)?\b|\bteam(?:ing)? up\b|stockade|scorchwell|\braids?\b|(?<!ashen )\braiders\b|granary|mirefen|greenwood|frost wastes|\bcroft|\bparty\b|\blfg\b/i;
export const CLOSED_PARTY = 'The adventurers of this realm keep to their own errands for now.';
export const CLOSED_PROFILE = 'You know them only by sight so far.';
export const CLOSED_ECON = 'The realm\'s bookkeepers have not opened their ledgers yet.';
