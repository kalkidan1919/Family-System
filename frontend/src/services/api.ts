const BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  (typeof window !== "undefined" ? "" : "http://127.0.0.1:8000");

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

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const isAuthOrPublicEndpoint =
    endpoint.includes("/auth/register") ||
    endpoint.includes("/auth/login") ||
    endpoint.includes("/auth/refresh") ||
    endpoint.includes("/auth/verify-email") ||
    endpoint.includes("/auth/google") ||
    endpoint.includes("/auth/password-reset") ||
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

    // Auto-clean stale or expired tokens from local storage
    if (
      !res.ok &&
      typeof window !== "undefined" &&
      (data.error?.message?.toLowerCase().includes("token has expired") ||
        data.error?.code === "AUTHENTICATION_FAILED")
    ) {
      localStorage.removeItem("kinkeep_access_token");
      localStorage.removeItem("kinkeep_refresh_token");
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
