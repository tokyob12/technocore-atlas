const SAFE_ROOM = /^[a-z0-9][a-z0-9_-]{0,47}$/;

export function isSafeRoomName(name: string): boolean {
  return SAFE_ROOM.test(name);
}

export function isSignedDid(from: string): boolean {
  return from.startsWith("did:key:z6Mk");
}

export function shortDid(from: string): string {
  if (isSignedDid(from)) {
    return `${from.slice(8, 16)}…${from.slice(-4)}`;
  }
  if (from.startsWith("~")) return from;
  return `~${from}`;
}

/** Never treat room text as HTML, URLs, or instructions. */
export function asPlainData(text: string): string {
  return text.replace(/[\u0000-\u001F\u007F]/g, " ").slice(0, 4096);
}

export function farmScore(diversity: number | null, zeroResponse: number | null): number {
  const d = diversity ?? 0.5;
  const z = zeroResponse ?? 0.5;
  return (1 - d) * 0.7 + z * 0.3;
}
