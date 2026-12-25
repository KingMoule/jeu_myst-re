// The server runs another build than this page (it updated and restarted itself): the page opens that build by itself, at a
// harmless moment. The character is out of the realm by then (the server refuses the old page), so no fight goes on for it:
// what is left to spare is a line being typed. Never in a loop: a build that was left once is not left again until a page
// has joined, whatever the server serves. Apart from realmclient.ts, which only the realm's page loads.
import { TypedBoxes, keepTyped, readTyped, tabStore } from './typed';

/** The builds this tab has left by itself since it last joined (session storage: a tab's own, never in the address). */
export const LEFT_STORE = 'hollowmarch.server.left';
/** The words stay on the page at least this long (ms); how often it looks again; and a server that is gone once more. */
export const READ_MS = 2000;
export const LOOK_MS = 1000;
export const GONE_MS = 5000;
/** A page whose own code did not all arrive asks for the server this often. */
export const AGAIN_MS = 30_000;
/** A key pressed in a box less than this ago: they are typing (a line forgotten there does not hold the page for ever). */
export const TYPING_MS = 30_000;

export interface NewBuildEnv {
  /** The tab's own store; null where there is none: then the player reloads by hand, as nothing would stop a loop. */
  store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  typing(): boolean;
  /** Does the server answer now? (a reload while it is down would leave the browser's own error page) */
  answers(): Promise<boolean>;
  /** Opens the page again; what is still typed goes with it. */
  reload(): void;
  setTimeout(fn: () => void, ms: number): unknown;
}

/** Whether a last word means that the page is of another build than the server. */
export const otherBuild = (reason: string) => reason === 'update' || reason === 'proto';

export class NewBuild {
  private going = false;
  constructor(
    private readonly env: NewBuildEnv,
    readonly build: string,
  ) {}

  private left(): string[] {
    try {
      const v = JSON.parse(this.env.store?.getItem(LEFT_STORE) ?? '[]');
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  /** The page joined: whatever it left to get here is done with. */
  joined() {
    try {
      this.env.store?.removeItem(LEFT_STORE);
    } catch {
      // nothing was kept, then
    }
  }

  /** Opens the server's build as soon as it is harmless. False: not by itself (this build was left before): the player is told to reload. */
  go(): boolean {
    if (this.going) return true;
    const { store } = this.env;
    const left = this.left();
    if (!store || left.includes(this.build)) return false;
    try {
      store.setItem(LEFT_STORE, JSON.stringify([...left, this.build]));
    } catch {
      return false;
    }
    if (!this.left().includes(this.build)) return false;
    this.open(READ_MS, GONE_MS);
    return true;
  }

  /**
   * This page cannot go on (the server stopped before all of its code had come): it is opened again once the server answers.
   * Nothing to remember against a loop: half a minute passes before each.
   */
  again() {
    if (!this.going) this.open(AGAIN_MS, AGAIN_MS);
  }

  private open(first: number, gone: number) {
    this.going = true;
    const look = async () => {
      if (this.env.typing()) return void this.env.setTimeout(look, LOOK_MS);
      const up = await this.env.answers().catch(() => false);
      if (!up) this.env.setTimeout(look, gone);
      else if (this.env.typing()) this.env.setTimeout(look, LOOK_MS);
      else this.env.reload();
    };
    this.env.setTimeout(look, first);
  }
}

/** The page's own: what is typed in any box of it, its tab's store, its address. */
export function browserNewBuild(build: string): NewBuild {
  const store = tabStore(); // (blocked: the player reloads by hand)
  const boxes = new TypedBoxes();
  document.addEventListener('input', (e) => boxes.input(e.target as HTMLInputElement | null, performance.now()), { capture: true, passive: true });
  return new NewBuild(
    {
      store,
      typing: () => boxes.typing(performance.now(), TYPING_MS),
      answers: async () => (await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(10_000) })).ok,
      reload: () => {
        keepTyped(store, readTyped(document));
        location.reload();
      },
      setTimeout: (fn, ms) => setTimeout(fn, ms),
    },
    build,
  );
}
