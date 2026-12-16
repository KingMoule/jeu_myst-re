// Read players' reports (in-game "Report a bug or give feedback": GitHub issues labelled player-report).
//   npx vite-node scripts/report.ts            list the open reports
//   npx vite-node scripts/report.ts 12 [13…]   decode each issue's game data: digest printed, JSON in reports/<n>.json
//   npx vite-node scripts/report.ts file.txt   decode a pasted HMR1:/HMR0: block from a file
// The digest (src/game/teledigest.ts) is what to read for bugs (errors, gear, place) and for balance (time split, xp/h,
// kills, deaths, damage by source, economy). Spoiler rule: never paste game details back to the owner.
import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { digest } from '../src/game/teledigest';

export function decodeBlock(text: string): unknown | null {
  const m = /HMR([01]):\s*([A-Za-z0-9+/=\s]+)/.exec(text);
  if (!m) return null;
  const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
  return JSON.parse((m[1] === '1' ? gunzipSync(buf) : buf).toString('utf8'));
}

const REPO = 'KingMoule/jeu_myst-re';
const gh = (args: string[]) => execFileSync('gh', args, { encoding: 'utf8' });
const args = process.argv.slice(2);
if (!args.length) {
  // REST only: cloud sessions refuse GraphQL, which `gh issue` uses
  const list = JSON.parse(gh(['api', `repos/${REPO}/issues?labels=player-report&state=open&per_page=50`])) as { number: number; title: string; pull_request?: unknown }[];
  const issues = list.filter((i) => !i.pull_request);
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
    console.log(digest(r));
  }
}
