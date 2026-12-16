/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  agentRules: false,
  devIndicators: false,
  images: {
    unoptimized: true,
  },
}

export default nextConfig
