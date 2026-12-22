import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // The card images never change under the same name for long: no new request for every deal.
  async headers() {
    return [{ source: '/cards/:file', headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000' }] }]
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'ztzoplidkicdribaxdfl.supabase.co',
      },
    ],
  },
}

export default nextConfig
