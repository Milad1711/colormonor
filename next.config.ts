import type { NextConfig } from "next";

// APK_EXPORT=1 → static export for the Android WebView build (see scripts/build-apk.sh)
const apkExport = process.env.APK_EXPORT === "1";

const nextConfig: NextConfig = {
  ...(apkExport
    ? { output: "export" as const, trailingSlash: true, images: { unoptimized: true } }
    : { output: "standalone" as const }),
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;
