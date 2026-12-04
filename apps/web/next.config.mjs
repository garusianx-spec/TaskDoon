import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { containerBuildId } from './scripts/container-build-id.mjs';

const monorepoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * The API the app talks to (`NEXT_PUBLIC_DATA_SOURCE=api`, the default). Its REST routes and its
 * Socket.IO gateway are proxied under this app's own origin, so the refresh cookie is first-party
 * and needs no CORS. In production the edge (nginx) routes both paths the same way.
 */
const apiOrigin = process.env.TASKIN_API_ORIGIN ?? 'http://localhost:4000';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  poweredByHeader: false,
  generateBuildId: async () => containerBuildId(),
  // The dev-tools badge sits bottom-left, over the composer's send button in this RTL layout.
  devIndicators: false,
  // Workspace packages ship compiled ES2022; let SWC bring them to the app's browser targets.
  transpilePackages: ['@taskin/contracts', '@taskin/jalali', '@taskin/text'],
  // The lockfile lives at the monorepo root; trace server files from there, not from apps/web.
  outputFileTracingRoot: monorepoRoot,
  // Socket.IO's path ends in a slash (`/rt/`); redirecting it to `/rt` would break the handshake.
  skipTrailingSlashRedirect: true,
  async redirects() {
    return [
      {
        source: '/login',
        destination: '/feed',
        permanent: true,
      },
      {
        source: '/signup',
        destination: '/feed',
        permanent: true,
      },
      {
        source: '/register',
        destination: '/feed',
        permanent: true,
      },
      {
        source: '/signin',
        destination: '/feed',
        permanent: true,
      },
      {
        source: '/auth/sign-up',
        destination: '/feed',
        permanent: true,
      },
      {
        source: '/auth/sign-in',
        destination: '/feed',
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/fonts/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=()' },
        ],
      },
      {
        source: '/invite/:path*',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      {
        source: '/s/:code',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
    ];
  },
  async rewrites() {
    return [
      { source: '/api/v1/:path*', destination: `${apiOrigin}/api/v1/:path*` },
      { source: '/s/:code', destination: `${apiOrigin}/api/v1/public/short-links/:code` },
      { source: '/rt/', destination: `${apiOrigin}/rt/` },
    ];
  },
};

export default nextConfig;
