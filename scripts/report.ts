// Read players' reports (in-game "Report a bug or give feedback": GitHub issues labelled player-report) and the home
// server's error reports (label server-report).
//   npx vite-node scripts/report.ts            list the open reports (both labels)
//   npx vite-node scripts/report.ts 12 [13…]   decode each issue's game data: digest printed, JSON in reports/<n>.json
//   npx vite-node scripts/report.ts file.txt   decode a pasted HMR1:/HMR0: block from a file
// The digest (src/game/teledigest.ts) is what to read for bugs (errors, gear, place) and for balance (time split, xp/h,
// kills, deaths, damage by source, economy). Spoiler rule: never paste game details back to the owner.
import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { digest } from '../src/game/teledigest';
import { decodeBlock, describeServerReport, isServerReport } from './reportdecode';

export { decodeBlock };

const REPO = 'KingMoule/jeu_myst-re';
const gh = (args: string[]) => execFileSync('gh', args, { encoding: 'utf8' });
const args = process.argv.slice(2);
if (!args.length) {
  // REST only: cloud sessions refuse GraphQL, which `gh issue` uses
  type Issue = { number: number; title: string; pull_request?: unknown };
  const byLabel = (label: string) => JSON.parse(gh(['api', `repos/${REPO}/issues?labels=${label}&state=open&per_page=50`])) as Issue[];
  const seen = new Set<number>();
  const issues = [...byLabel('player-report'), ...byLabel('server-report')]
    .filter((i) => !i.pull_request && !seen.has(i.number) && seen.add(i.number))
    .sort((a, b) => b.number - a.number);
  console.log(issues.length ? issues.map((i) => `#${i.number} ${i.title}`).join('\n') : 'No open player reports.');
} else {
  if (!existsSync('reports')) mkdirSync('reports');
  for (const a of args) {
    let text: string;
    let title = a;
    if (/^\d+$/.test(a)) {
      const j = JSON.parse(gh(['api', `repos/${REPO}/issues/${a}`]));
      j.body ??= '';
      j.comments = JSON.parse(gh(['api', `repos/${REPO}/issues/${a}/comments?per_page=100`]));
      title = `#${a} ${j.title}`;
      // the data may sit in the body or, when it was too large for the link, in a comment
      text = [j.body, ...(j.comments ?? []).map((c: { body: string }) => c.body)].join('\n');
      console.log(`\n==== ${title}\n${j.body.split('\n---')[0].trim()}\n`);
    } else text = readFileSync(a, 'utf8');
    const r = decodeBlock(text);
    if (!r) {
      console.log('(no game data in it)');
      continue;
    }
    if (/^\d+$/.test(a)) writeFileSync(`reports/${a}.json`, JSON.stringify(r, null, 1));
    if (isServerReport(r)) {
      console.log(describeServerReport(r));
      continue;
    }
    // filed by the home server: the player's words travel inside the data
    const note = (r as { note?: unknown }).note;
    if (typeof note === 'string' && note) console.log(`Player's note: ${note}\n`);
    console.log(digest(r));
  }
}
