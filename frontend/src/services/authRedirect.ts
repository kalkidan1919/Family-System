const PENDING_AUTH_NEXT_KEY = "kinkeep_pending_auth_next";
const PENDING_AUTH_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

const AUTH_LOOP_PREFIXES = [
  "/login",
  "/register",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
  "/auth/",
];

interface StoredPendingRedirect {
  path: string;
  email: string;
  expiresAt: number;
}

/** Ensures a redirect target stays inside Adera and never loops back into auth screens. */
export function sanitizeNextPath(raw?: string | null): string | null {
  const val = (raw || "").trim();
  if (!val || !val.startsWith("/") || val.startsWith("//") || val.startsWith("/\\")) {
    return null;
  }
  const lower = val.toLowerCase();
  if (AUTH_LOOP_PREFIXES.some((prefix) => lower === prefix || lower.startsWith(`${prefix}?`) || lower.startsWith(prefix))) {
    return null;
  }
  return val;
}

export function savePendingAuthNext(nextPath?: string | null, email?: string | null): void {
  if (typeof window === "undefined") return;
  const safePath = sanitizeNextPath(nextPath);
  if (!safePath) return;

  const payload: StoredPendingRedirect = {
    path: safePath,
    email: (email || "").trim().toLowerCase(),
    expiresAt: Date.now() + PENDING_AUTH_TTL_MS,
  };
  const serialized = JSON.stringify(payload);
  try {
    sessionStorage.setItem(PENDING_AUTH_NEXT_KEY, serialized);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  try {
    localStorage.setItem(PENDING_AUTH_NEXT_KEY, serialized);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function readStoredPending(storage: Storage): StoredPendingRedirect | null {
  try {
    const raw = storage.getItem(PENDING_AUTH_NEXT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPendingRedirect>;
    if (!parsed || typeof parsed.path !== "string" || typeof parsed.expiresAt !== "number") {
      storage.removeItem(PENDING_AUTH_NEXT_KEY);
      return null;
    }
    if (Date.now() > parsed.expiresAt) {
      storage.removeItem(PENDING_AUTH_NEXT_KEY);
      return null;
    }
    const safePath = sanitizeNextPath(parsed.path);
    if (!safePath) {
      storage.removeItem(PENDING_AUTH_NEXT_KEY);
      return null;
    }
    return {
      path: safePath,
      email: typeof parsed.email === "string" ? parsed.email.trim().toLowerCase() : "",
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

export function getPendingAuthNext(email?: string | null): string | null {
  if (typeof window === "undefined") return null;
  const normalizedEmail = (email || "").trim().toLowerCase();
  const candidates = [
    readStoredPending(window.sessionStorage),
    readStoredPending(window.localStorage),
  ].filter(Boolean) as StoredPendingRedirect[];

  for (const entry of candidates) {
    if (entry.email && normalizedEmail && entry.email !== normalizedEmail) {
      continue;
    }
    return entry.path;
  }
  return null;
}

export function clearPendingAuthNext(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(PENDING_AUTH_NEXT_KEY);
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem(PENDING_AUTH_NEXT_KEY);
  } catch {
    // Ignore
  }
}

export function resolveAuthNext(explicitNext?: string | null, email?: string | null): string | null {
  const fromArg = sanitizeNextPath(explicitNext);
  if (fromArg) return fromArg;

  if (typeof window !== "undefined") {
    const fromQuery = sanitizeNextPath(new URLSearchParams(window.location.search).get("next"));
    if (fromQuery) return fromQuery;
  }

  return getPendingAuthNext(email);
}

export function buildAuthLink(
  basePath: string,
  params: { next?: string | null; email?: string | null; name?: string | null }
): string {
  const qs = new URLSearchParams();
  const safeNext = sanitizeNextPath(params.next);
  if (safeNext) qs.set("next", safeNext);
  if (params.email?.trim()) qs.set("email", params.email.trim());
  if (params.name?.trim()) qs.set("name", params.name.trim());
  const queryString = qs.toString();
  return queryString ? `${basePath}?${queryString}` : basePath;
}
