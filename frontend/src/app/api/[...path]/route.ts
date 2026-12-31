import { NextRequest } from "next/server";

const BACKEND_BASE = (
  process.env.INTERNAL_BACKEND_URL ||
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

export const dynamic = "force-dynamic";

async function proxyRequest(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (
    !pathname.startsWith("/api/") ||
    pathname.includes("..") ||
    pathname.includes("\\") ||
    pathname.toLowerCase().includes("%2e%2e")
  ) {
    return Response.json(
      {
        success: false,
        error: { code: "INVALID_PATH", message: "Invalid API path." },
      },
      { status: 400 }
    );
  }

  const targetUrl = `${BACKEND_BASE}${pathname}${request.nextUrl.search}`;

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower !== "host" && lower !== "connection" && lower !== "content-length") {
      headers.set(key, value);
    }
  });

  const hasBody = !["GET", "HEAD"].includes(request.method.toUpperCase());
  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  const isMultipart = contentType.includes("multipart/form-data");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90000);
  let backendRes: Response;
  try {
    const fetchInit: RequestInit & { duplex?: "half" } = {
      method: request.method,
      headers,
      redirect: "manual",
      signal: controller.signal,
    };
    if (hasBody) {
      // Django reads a body only up to its Content-Length, so a stream sent without one
      // arrives empty. Stream uploads only when the browser told us the size.
      const contentLength = request.headers.get("content-length");
      if (isMultipart && request.body && contentLength) {
        headers.set("content-length", contentLength);
        fetchInit.body = request.body;
        fetchInit.duplex = "half";
      } else {
        fetchInit.body = await request.arrayBuffer();
      }
    }
    backendRes = await fetch(targetUrl, fetchInit);
  } catch (err: any) {
    clearTimeout(timeout);
    return Response.json(
      {
        success: false,
        error: {
          code: "BACKEND_UNREACHABLE",
          message: err?.name === "AbortError" ? "Backend request timed out." : "Backend service unavailable.",
        },
      },
      { status: err?.name === "AbortError" ? 504 : 502 }
    );
  }
  clearTimeout(timeout);

  const resHeaders = new Headers();
  backendRes.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (
      lower !== "content-encoding" &&
      lower !== "content-length" &&
      lower !== "transfer-encoding" &&
      lower !== "x-powered-by" &&
      lower !== "server"
    ) {
      resHeaders.append(key, value);
    }
  });
  resHeaders.set("X-Content-Type-Options", "nosniff");
  const respType = (resHeaders.get("content-type") || "").toLowerCase();
  if (
    respType.startsWith("image/") ||
    respType.startsWith("video/") ||
    respType.startsWith("audio/") ||
    respType.includes("application/pdf") ||
    respType.includes("application/octet-stream")
  ) {
    resHeaders.set("Content-Security-Policy", "default-src 'none'; sandbox");
  }

  return new Response(backendRes.body, {
    status: backendRes.status,
    statusText: backendRes.statusText,
    headers: resHeaders,
  });
}

export async function GET(request: NextRequest) {
  return proxyRequest(request);
}

export async function POST(request: NextRequest) {
  return proxyRequest(request);
}

export async function PUT(request: NextRequest) {
  return proxyRequest(request);
}

export async function PATCH(request: NextRequest) {
  return proxyRequest(request);
}

export async function DELETE(request: NextRequest) {
  return proxyRequest(request);
}

export async function OPTIONS(request: NextRequest) {
  return proxyRequest(request);
}

export async function HEAD(request: NextRequest) {
  return proxyRequest(request);
}
