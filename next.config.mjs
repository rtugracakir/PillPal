/** @type {import('next').NextConfig} */
const isStatic = process.env.STATIC_EXPORT === "1";
const base = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig = {
  reactStrictMode: true,
  // Static build for GitHub Pages and the Android app: no server, API logic runs in the browser.
  ...(isStatic ? { output: "export", trailingSlash: true, images: { unoptimized: true }, basePath: base || undefined } : {}),
};

export default nextConfig;
