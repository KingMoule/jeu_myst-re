// Entry point: `npm run server` (build + start) or `node dist-server/main.js` (start).
// Stops cleanly on Ctrl+C (SIGINT, also on Windows), SIGTERM, Ctrl+Break (SIGBREAK, Windows) and on a
// `{ cmd: 'shutdown' }` IPC message: on Windows a parent process cannot send a catchable signal, so the supervisor
// (server/run.ts, later) asks through IPC.
import { join } from 'node:path';
import { startServer, logLine } from './app';
import { loadConfig } from './config';
import { openLog } from './log';
import { applyProcessMode } from './ops';

async function main() {
  let loaded;
  try {
    loaded = loadConfig();
  } catch (e) {
    logLine(`config error: ${(e as Error).message}`);
    process.exit(2);
  }
  const c = loaded.config;
  // every line from here also goes to <dataDir>/logs/server.log, rotated by size (S1.6)
  const log = openLog({ dir: join(c.dataDir, 'logs'), maxBytes: c.logMaxMB * 1048576, keep: c.logKeep }).line;
  if (loaded.file) log(`config ${loaded.file}`);
  for (const w of loaded.warnings) log(w);
  applyProcessMode(c, log);
  const app = await startServer(c, { log });
  // errors nothing caught: logged and filed as server reports (deduplicated, capped); after an uncaught exception the
  // process exits and the supervisor (S1.7) restarts it
  process.on('uncaughtException', (e) => {
    log(`error uncaught: ${(e as Error)?.message ?? e}`);
    app.reports.serverErrorSync(e);
    process.exit(1);
  });
  process.on('unhandledRejection', (e) => {
    log(`error unhandled rejection: ${(e as Error)?.message ?? e}`);
    app.reports.serverError(e);
  });

  let stopping = false;
  const stop = (reason: string) => {
    if (stopping) {
      log(`stop forced (${reason})`);
      process.exit(1);
    }
    stopping = true;
    setTimeout(() => {
      log('stop timed out');
      process.exit(1);
    }, 10_000).unref();
    app.close(reason).then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM'];
  if (process.platform === 'win32') signals.push('SIGBREAK');
  for (const sig of signals) process.on(sig, () => stop(sig));
  process.on('message', (m) => {
    if (m && typeof m === 'object' && (m as { cmd?: unknown }).cmd === 'shutdown') stop('ipc');
  });
}

main().catch((e) => {
  logLine(`failed to start: ${(e as Error)?.message ?? e}`);
  process.exit(1);
});
