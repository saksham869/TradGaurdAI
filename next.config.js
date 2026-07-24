// Boot assertion: a production server must never start with auth disabled.
// (Build phase is exempt so CI/build machines don't need production secrets.)
module.exports = (phase) => {
  if (phase === 'phase-production-server' && !process.env.CLERK_SECRET_KEY) {
    throw new Error(
      '[boot] FATAL: production server started without CLERK_SECRET_KEY. ' +
        'Refusing to start with auth disabled. Set CLERK_SECRET_KEY and ' +
        'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY in the environment.'
    )
  }
  return nextConfig
}

// Content-Security-Policy. Shipped REPORT-ONLY first: it logs violations to the
// browser console without breaking the app. Watch for a week, then promote the
// key to 'Content-Security-Policy' to enforce.
// 'unsafe-inline'/'unsafe-eval' in script-src are required by Next's dev overlay
// and inline bootstrap; tighten with a nonce when moving to enforcement.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.clerk.accounts.dev https://*.clerk.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://images.unsplash.com https://img.clerk.com https://*.clerk.com",
  "font-src 'self' data:",
  "connect-src 'self' https://*.clerk.accounts.dev https://*.clerk.com https://*.pusher.com wss://*.pusher.com https://*.upstash.io",
  "frame-src 'self' https://*.clerk.accounts.dev https://*.clerk.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ')

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Never ship source maps of server/client code to production browsers
  productionBrowserSourceMaps: false,

  // archiver's package.json "exports" field breaks webpack bundling in the
  // API route build — keep it external and required natively at runtime.
  experimental: {
    serverComponentsExternalPackages: ['archiver'],
  },

  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'img.clerk.com' },
    ],
  },

  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          // Prevent clickjacking
          { key: 'X-Frame-Options',           value: 'DENY' },
          // Prevent MIME-type sniffing
          { key: 'X-Content-Type-Options',     value: 'nosniff' },
          // Referrer policy — don't leak URL to 3rd parties
          { key: 'Referrer-Policy',             value: 'strict-origin-when-cross-origin' },
          // XSS protection (legacy browsers)
          { key: 'X-XSS-Protection',            value: '1; mode=block' },
          // Disable sensitive browser features
          { key: 'Permissions-Policy',          value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
          // Force HTTPS (production only — Vercel handles TLS)
          { key: 'Strict-Transport-Security',   value: 'max-age=63072000; includeSubDomains; preload' },
          // DNS prefetch control
          { key: 'X-DNS-Prefetch-Control',      value: 'on' },
          // CSP — report-only for now (see note above); frame-ancestors backs up X-Frame-Options
          { key: 'Content-Security-Policy-Report-Only', value: CSP },
        ],
      },
      {
        // API routes — add CORS lock-down (same origin only)
        source: '/api/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Cache-Control',           value: 'no-store, no-cache, must-revalidate' },
        ],
      },
    ]
  },
}