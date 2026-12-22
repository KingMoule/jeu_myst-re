// S3.6b: the words for the realm server's last word. Apart from realmclient.ts, which only the realm's page loads.
/** What the page says of a `bye` the player should understand (any other: `BYE_OTHER`). */
export const BYE_TEXT: Record<string, string> = {
  starting: 'The realm is still waking up. Reload the page in a minute.',
  update: 'A new version is out: reload the page.',
  elsewhere: 'The realm was opened in another tab.',
  full: 'The realm is full right now. Try again in a little while.',
  broken: 'The realm cannot open your character right now. Nothing was deleted: tell the person who runs the server.',
  idle: 'You were away and another player needed the seat. Reload the page to come back.',
  flood: 'This page sent too much at once and was disconnected. Reload the page to come back.',
  revoked: 'Your invite link no longer works. Ask the person who runs the server for a new one.',
};
export const BYE_OTHER = 'The realm closed the connection.';
