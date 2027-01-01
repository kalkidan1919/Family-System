/** @type {import('next').NextConfig} */
const isProd = process.env.NODE_ENV === "production";
const backendOrigin = (() => {
  try {
    return process.env.NEXT_PUBLIC_BACKEND_URL
      ? new URL(process.env.NEXT_PUBLIC_BACKEND_URL).origin
      : "";
  } catch {
    return "";
  }
})();

const isLocalBackend = !backendOrigin || backendOrigin.startsWith("http://");

const connectSrc = [
  "'self'",
  backendOrigin,
  "https://*.onrender.com",
  "https://accounts.google.com",
  "https://oauth2.googleapis.com",
  "https://api.chapa.co",
  "https://*.tile.openstreetmap.org",
  "https://nominatim.openstreetmap.org",
  ...(!isProd || isLocalBackend ? ["http://127.0.0.1:8000", "http://localhost:8000"] : []),
]
  .filter(Boolean)
  .join(" ");

const imgSrc = [
  "'self'",
  "data:",
  "blob:",
  backendOrigin,
  "https:",
  ...(!isProd || isLocalBackend ? ["http://127.0.0.1:8000", "http://localhost:8000"] : []),
]
  .filter(Boolean)
  .join(" ");

const mediaSrc = [
  "'self'",
  "data:",
  "blob:",
  backendOrigin,
  "https:",
  ...(!isProd || isLocalBackend ? ["http://127.0.0.1:8000", "http://localhost:8000"] : []),
]
  .filter(Boolean)
  .join(" ");

const cspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"} https://accounts.google.com`,
  "style-src 'self' 'unsafe-inline' https://unpkg.com https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `img-src ${imgSrc}`,
  `media-src ${mediaSrc}`,
  `connect-src ${connectSrc}`,
  "frame-src 'self' https://accounts.google.com https://checkout.chapa.co https://www.openstreetmap.org https://openstreetmap.org",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com https://checkout.chapa.co",
  ...(isProd && !isLocalBackend ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  ...(!isLocalBackend
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains; preload",
        },
      ]
    : []),
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), geolocation=()",
  },
  {
    key: "Content-Security-Policy",
    value: cspDirectives,
  },
];

const nextConfig = {
  skipTrailingSlashRedirect: true,
  poweredByHeader: false,
  images: {
    formats: ["image/webp"],
    minimumCacheTTL: 31536000,
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion"],
  },
  async headers() {
    return [
      {
        source: "/assets/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
