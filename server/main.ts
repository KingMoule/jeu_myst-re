// Entry point: `npm run server` (build + start) or `node dist-server/main.js` (start).
// Stops cleanly on Ctrl+C (SIGINT, also on Windows), SIGTERM, Ctrl+Break (SIGBREAK, Windows) and on a
// `{ cmd: 'shutdown' }` IPC message: on Windows a parent process cannot send a catchable signal, so the supervisor
// (server/run.ts, later) asks through IPC.
import { startServer, logLine } from './app';
import { loadConfig } from './config';

async function main() {
  let loaded;
  try {
    loaded = loadConfig();
  } catch (e) {
    logLine(`config error: ${(e as Error).message}`);
    process.exit(2);
  }
  if (loaded.file) logLine(`config ${loaded.file}`);
  for (const w of loaded.warnings) logLine(w);
  const app = await startServer(loaded.config);

  let stopping = false;
  const stop = (reason: string) => {
    if (stopping) {
      logLine(`stop forced (${reason})`);
      process.exit(1);
    }
    stopping = true;
    setTimeout(() => {
      logLine('stop timed out');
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
