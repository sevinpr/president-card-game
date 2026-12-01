import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomView } from './types.js';

export interface Session {
  code: string;
  token: string;
}

const key = (code: string) => `president.room.${code}`;

export function saveSession(s: Session) {
  try {
    localStorage.setItem(key(s.code), s.token);
  } catch {
    /* ignore */
  }
}

export function loadSession(code: string): Session | null {
  try {
    const token = localStorage.getItem(key(code));
    return token ? { code, token } : null;
  } catch {
    return null;
  }
}

export function forgetSession(code: string) {
  try {
    localStorage.removeItem(key(code));
  } catch {
    /* ignore */
  }
}

interface PostResult {
  token?: string;
  view?: RoomView;
  error?: string;
}

export async function post(body: Record<string, unknown>): Promise<PostResult> {
  try {
    const r = await fetch('/api/room', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await r.json().catch(() => ({}))) as PostResult;
    if (!r.ok) return { error: data.error ?? `Request failed (${r.status})` };
    return data;
  } catch {
    return { error: 'Network error — check your connection.' };
  }
}

const POLL_MS = 1200;
const HIDDEN_POLL_MS = 4000;
const PING_EVERY = 8;

/** Polls the room and exposes `send` for actions. */
export function useRoom(session: Session) {
  const { code, token } = session;
  const [view, setView] = useState<RoomView | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [netError, setNetError] = useState<string | null>(null);
  const version = useRef(-1);
  const kick = useRef<() => void>(() => {});

  const accept = useCallback((v: RoomView) => {
    if (v.version >= version.current) {
      version.current = v.version;
      setView(v);
    }
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let n = 0;

    const tick = async () => {
      clearTimeout(timer);
      const ping = n++ % PING_EVERY === 0;
      try {
        const qs = new URLSearchParams({ code, token, v: String(version.current) });
        if (ping) qs.set('ping', '1');
        const r = await fetch(`/api/room?${qs}`, { cache: 'no-store' });
        const data = await r.json().catch(() => ({}));
        if (stopped) return;
        if (r.ok) {
          setNetError(null);
          if (!data.unchanged) accept(data as RoomView);
        } else if (r.status === 404 || r.status === 403) {
          setFatal(data.error ?? 'Room unavailable.');
          return;
        } else {
          setNetError(data.error ?? `Server error (${r.status}) — retrying…`);
        }
      } catch {
        if (!stopped) setNetError('Connection problem — retrying…');
      }
      if (!stopped) timer = setTimeout(tick, document.hidden ? HIDDEN_POLL_MS : POLL_MS);
    };

    kick.current = () => {
      n = 0; // next poll pings
      tick();
    };
    const onVisible = () => !document.hidden && kick.current();
    document.addEventListener('visibilitychange', onVisible);
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [code, token, accept]);

  const send = useCallback(
    async (action: string, extra: Record<string, unknown> = {}): Promise<string | null> => {
      const r = await post({ action, code, token, ...extra });
      if (r.view) accept(r.view);
      return r.error ?? null;
    },
    [code, token, accept],
  );

  return { view, fatal, netError, send };
}
