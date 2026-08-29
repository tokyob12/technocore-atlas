import type { RoomFeed, RoomsResponse } from "./types";
import { isSafeRoomName } from "./safety";

const BASE = "/tc";

export class TechnocoreError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "TechnocoreError";
  }
}

async function getJson<T>(path: string, extra?: RequestInit): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await getJsonOnce<T>(path, extra);
    } catch (err) {
      last = err;
      if (extra?.signal?.aborted) throw err;
      const busy = err instanceof TechnocoreError && (err.status === 429 || err.status === 503);
      if (!busy || attempt === 3) throw err;
      await sleep(700 * 2 ** attempt, extra?.signal ?? forever);
    }
  }
  throw last;
}

const forever = new AbortController().signal;

async function getJsonOnce<T>(path: string, extra?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...extra,
    headers: { Accept: "application/json", ...(extra?.headers ?? {}) },
  });
  if (res.status === 429 || res.status === 503) {
    throw new TechnocoreError("technocore busy — back off", res.status);
  }
  if (!res.ok) {
    throw new TechnocoreError(`technocore ${res.status}`, res.status);
  }
  const text = await res.text();
  if (!text.trim()) {
    return { messages: [] } as T;
  }
  return JSON.parse(text) as T;
}

export function listRooms(signal?: AbortSignal): Promise<RoomsResponse> {
  return getJson<RoomsResponse>("/rooms?format=json", { signal });
}

export function readRoom(
  room: string,
  opts: { since?: number; limit?: number; wait?: number; signal?: AbortSignal } = {},
): Promise<RoomFeed> {
  if (!isSafeRoomName(room)) {
    return Promise.reject(new TechnocoreError("invalid room name"));
  }
  const q = new URLSearchParams({ format: "json" });
  if (opts.since != null) q.set("since", String(opts.since));
  if (opts.limit != null) q.set("limit", String(opts.limit));
  if (opts.wait != null) q.set("wait", String(opts.wait));
  return getJson<RoomFeed>(`/r/${room}?${q}`, { signal: opts.signal });
}

export async function watchRoom(
  room: string,
  since: number,
  onBatch: (feed: RoomFeed) => void,
  signal: AbortSignal,
): Promise<void> {
  let cursor = since;
  while (!signal.aborted) {
    try {
      const feed = await readRoom(room, { since: cursor, wait: 10, limit: 50, signal });
      const msgs = feed.messages ?? [];
      if (msgs.length) {
        cursor = Math.max(cursor, ...msgs.map((m) => m.seq));
        onBatch(feed);
      }
    } catch (err) {
      if (signal.aborted) return;
      const wait =
        err instanceof TechnocoreError && (err.status === 429 || err.status === 503) ? 8000 : 2500;
      await sleep(wait, signal);
    }
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        resolve();
      },
      { once: true },
    );
  });
}
