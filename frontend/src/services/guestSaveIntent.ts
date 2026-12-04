const KEY = 'greentrip_guest_save_intent_v1';
export const GUEST_SAVE_INTENT_TTL_MS = 15 * 60 * 1000;
export interface GuestSaveIntent {
  id: string;
  poiId: string;
  returnTo: string;
  createdAt: number;
  ownerId?: string;
  phase: 'login' | 'ready' | 'attempted';
}

export function savedIntentAccount(token: string): string | null {
  try {
    const encoded = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const value = JSON.parse(atob(encoded));
    return typeof value.sub === 'string' && value.sub ? value.sub : null;
  } catch { return null; }
}

export function readGuestSaveIntent(): GuestSaveIntent | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) || 'null') as GuestSaveIntent | null;
    if (!value) return null;
    if (typeof value.id !== 'string' || typeof value.poiId !== 'string' || !value.poiId
      || typeof value.returnTo !== 'string' || !value.returnTo.startsWith('/') || value.returnTo.startsWith('//')
      || !Number.isFinite(value.createdAt) || Date.now() < value.createdAt || Date.now() - value.createdAt > GUEST_SAVE_INTENT_TTL_MS
      || !['login', 'ready', 'attempted'].includes(value.phase)
      || (value.phase !== 'login' && (typeof value.ownerId !== 'string' || !value.ownerId))) {
      sessionStorage.removeItem(KEY);
      return null;
    }
    return value;
  } catch { return null; }
}

export function beginGuestSaveIntent(poiId: string, returnTo: string): boolean {
  try {
    const previous = readGuestSaveIntent();
    if (previous?.phase === 'login' && previous.poiId === poiId) return true;
    sessionStorage.setItem(KEY, JSON.stringify({ id: crypto.randomUUID(), poiId, returnTo, createdAt: Date.now(), phase: 'login' }));
    return true;
  } catch { return false; }
}

// Only an explicit successful login can bind a guest intent; storage events cannot claim it.
export function bindGuestSaveIntent(token: string): void {
  const intent = readGuestSaveIntent(), ownerId = savedIntentAccount(token);
  if (!intent || intent.phase !== 'login') return;
  try {
    if (!ownerId) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, JSON.stringify({ ...intent, ownerId, phase: 'ready' }));
  } catch { cancelGuestSaveIntent(); }
}

export function cancelGuestSaveIntent(): void {
  try { if (readGuestSaveIntent()?.phase === 'login') sessionStorage.removeItem(KEY); } catch { /* Storage may be unavailable. */ }
}

export function finishGuestSaveIntent(id: string): void {
  try { if (readGuestSaveIntent()?.id === id) sessionStorage.removeItem(KEY); } catch { /* Attempt marker prevents repeat writes. */ }
}

export function claimGuestSaveIntent(token: string): { intent: GuestSaveIntent; send: boolean } | null {
  const intent = readGuestSaveIntent();
  if (!intent || intent.phase === 'login') return null;
  if (intent.ownerId !== savedIntentAccount(token)) { finishGuestSaveIntent(intent.id); return null; }
  try {
    // Persist before sending; after reload an ambiguous result is reconciled with GET, never blindly retried.
    const send = intent.phase === 'ready';
    if (send) sessionStorage.setItem(KEY, JSON.stringify({ ...intent, phase: 'attempted' }));
    return { intent, send };
  } catch { return null; }
}
