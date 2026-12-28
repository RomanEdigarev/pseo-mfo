import type { NextConfig } from 'next';
import path from 'node:path';

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  outputFileTracingRoot: path.resolve(process.cwd()),
  async redirects() {
    return [
      {
        source: '/zaimy/refinansirovanie-kreditnyh-kart',
        destination: '/zaimy/refinansirovanie-kreditnyh-kart-drugih-bankov',
        statusCode: 301,
      },
    ];
  },
};

export default nextConfig;
