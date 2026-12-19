import { NextRequest } from "next/server";

const BACKEND_BASE = (
  process.env.INTERNAL_BACKEND_URL ||
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

export const dynamic = "force-dynamic";

async function proxyRequest(request: NextRequest) {
  const targetUrl = `${BACKEND_BASE}${request.nextUrl.pathname}${request.nextUrl.search}`;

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
      if (isMultipart && request.body) {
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
      lower !== "transfer-encoding"
    ) {
      resHeaders.append(key, value);
    }
  });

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
