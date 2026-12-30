export const BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  (typeof window !== "undefined" ? "" : "http://127.0.0.1:8000");

/** Resolves a backend-relative media URL (e.g. /api/v1/...) to the configured backend host. */
export function resolveMediaUrl(rawUrl?: string | null): string {
  const val = (rawUrl || "").trim();
  if (!val) return "";
  if (val.startsWith("blob:") || val.startsWith("data:")) {
    return val;
  }
  const normalizedLocal = val.replace(/^https?:\/\/(127\.0\.0\.1|localhost):8000(\/api\/)/i, "$2");
  if (/^https?:\/\//i.test(normalizedLocal)) {
    return normalizedLocal;
  }
  const cleanRel = normalizedLocal.startsWith("assets/") ? `/${normalizedLocal}` : normalizedLocal;
  if (cleanRel.startsWith("/") && !cleanRel.startsWith("//") && !cleanRel.startsWith("/\\") && BACKEND_URL) {
    if (cleanRel.startsWith("/assets/")) return cleanRel;
    return `${BACKEND_URL.replace(/\/$/, "")}${cleanRel}`;
  }
  if (cleanRel.startsWith("/") && !cleanRel.startsWith("//") && !cleanRel.startsWith("/\\")) {
    return cleanRel;
  }
  return "";
}

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

let inFlightRefresh: Promise<string | null> | null = null;

async function performRefreshCall(): Promise<string | null> {
  const prevAccess = localStorage.getItem("kinkeep_access_token");
  const refreshToken = localStorage.getItem("kinkeep_refresh_token");
  if (!refreshToken) return null;

  try {
    const res = await fetch(`${BACKEND_URL}/api/v1/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
      credentials: "include",
    });
    const raw = await res.text();
    const parsed = raw ? JSON.parse(raw) : null;
    if (res.ok && parsed?.success && parsed?.data?.access_token) {
      localStorage.setItem("kinkeep_access_token", parsed.data.access_token);
      if (parsed.data.refresh_token) {
        localStorage.setItem("kinkeep_refresh_token", parsed.data.refresh_token);
      }
      return parsed.data.access_token as string;
    }
  } catch {
    // Refresh failed; check if another tab just rotated tokens before clearing
  }

  // If another tab completed a rotation while this call was in flight, reuse the new access token
  const latestAccess = localStorage.getItem("kinkeep_access_token");
  if (latestAccess && latestAccess !== prevAccess) {
    return latestAccess;
  }

  localStorage.removeItem("kinkeep_access_token");
  localStorage.removeItem("kinkeep_refresh_token");
  localStorage.removeItem("kinkeep_user");
  window.dispatchEvent(new Event("kinkeep-auth-changed"));
  return null;
}

async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (inFlightRefresh) return inFlightRefresh;

  const initialAccess = localStorage.getItem("kinkeep_access_token");
  inFlightRefresh = (async () => {
    const locksApi = typeof navigator !== "undefined" ? (navigator as any).locks : null;
    if (locksApi && typeof locksApi.request === "function") {
      return await locksApi.request("kinkeep-token-refresh", async () => {
        const currentAccess = localStorage.getItem("kinkeep_access_token");
        if (currentAccess && initialAccess && currentAccess !== initialAccess) {
          return currentAccess;
        }
        return await performRefreshCall();
      });
    }
    return await performRefreshCall();
  })();

  try {
    return await inFlightRefresh;
  } finally {
    inFlightRefresh = null;
  }
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {},
  _retriedAfterRefresh = false
): Promise<ApiResponse<T>> {
  const isAuthOrPublicEndpoint =
    endpoint.includes("/auth/register") ||
    endpoint.includes("/auth/login") ||
    endpoint.includes("/auth/refresh") ||
    endpoint.includes("/auth/verify-email") ||
    endpoint.includes("/auth/google") ||
    endpoint.includes("/auth/password-reset") ||
    endpoint.includes("/platform-admin/status") ||
    endpoint.includes("/support/chatbot") ||
    endpoint.includes("/public/");

  // Only attach Bearer token if NOT an unauthenticated/auth endpoint
  const token =
    !isAuthOrPublicEndpoint && typeof window !== "undefined"
      ? localStorage.getItem("kinkeep_access_token")
      : null;

  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    Accept: "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  try {
    const res = await fetch(`${BACKEND_URL}${endpoint}`, {
      ...options,
      headers,
      credentials: "include", // Include cookies for HTTP-only JWTs
    });

    const rawText = await res.text();
    let data: ApiResponse<T>;
    try {
      data = rawText ? JSON.parse(rawText) : ({ success: res.ok } as ApiResponse<T>);
    } catch {
      return {
        success: false,
        error: {
          code: `HTTP_${res.status}`,
          message:
            res.status >= 500
              ? "Server error occurred. Please try again later."
              : "Unexpected response from server.",
        },
      };
    }

    // Transparently rotate expired access token once via single-flight refresh
    if (res.status === 401 && !isAuthOrPublicEndpoint && !_retriedAfterRefresh && typeof window !== "undefined") {
      const refreshedToken = await refreshAccessToken();
      if (refreshedToken) {
        return apiRequest<T>(endpoint, options, true);
      }
      return {
        success: false,
        error: {
          code: "SESSION_EXPIRED",
          message: "Your session has expired. Please sign in again to save changes.",
        },
      };
    }

    return data;
  } catch (error: any) {
    return {
      success: false,
      error: {
        code: "NETWORK_ERROR",
        message: error.message || "Failed to connect to the server.",
      },
    };
  }
}
