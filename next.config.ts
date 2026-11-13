import type { NextConfig } from 'next';
const config: NextConfig = {
 devIndicators: false,
 // Brand artwork is already compressed WebP; serving it directly avoids a
 // platform-specific Sharp binary in the Cloudflare Worker bundle.
 images: { unoptimized: true },
};
export default config;
