import { apiRequest } from "@/services/api";

const GOOGLE_OAUTH_STATE_KEY = "kinkeep_google_oauth_state";
const GOOGLE_OAUTH_NEXT_KEY = "kinkeep_google_oauth_next";

/**
 * Initiates the Google OAuth 2.0 flow by requesting an authorized URL and signed state token
 * from the backend, then redirecting the browser to Google's account selection screen.
 */
export async function startGoogleOAuth(
  mode: "login" | "register",
  nextPath?: string | null
): Promise<string | null> {
  const redirectUri = `${window.location.origin}/auth/google/callback`;
  const res = await apiRequest<{ authorization_url: string; state: string }>(
    `/api/v1/auth/google/url?mode=${encodeURIComponent(mode)}&redirect_uri=${encodeURIComponent(redirectUri)}`
  );

  if (!res.success || !res.data?.authorization_url) {
    return res.error?.message || "Unable to connect to Google authentication. Please try again.";
  }

  if (typeof window !== "undefined") {
    if (res.data.state) {
      sessionStorage.setItem(GOOGLE_OAUTH_STATE_KEY, res.data.state);
    }
    if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//") && !nextPath.startsWith("/\\")) {
      sessionStorage.setItem(GOOGLE_OAUTH_NEXT_KEY, nextPath);
    } else {
      sessionStorage.removeItem(GOOGLE_OAUTH_NEXT_KEY);
    }
  }

  window.location.href = res.data.authorization_url;
  return null;
}

export function getStoredGoogleOAuthState(): string | null {
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem(GOOGLE_OAUTH_STATE_KEY);
}

export function getStoredGoogleOAuthNext(): string | null {
  if (typeof window === "undefined") return null;
  const val = sessionStorage.getItem(GOOGLE_OAUTH_NEXT_KEY);
  return val && val.startsWith("/") && !val.startsWith("//") && !val.startsWith("/\\") ? val : null;
}

export function clearStoredGoogleOAuthState(): void {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(GOOGLE_OAUTH_STATE_KEY);
  sessionStorage.removeItem(GOOGLE_OAUTH_NEXT_KEY);
}
