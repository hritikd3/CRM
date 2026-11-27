/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  productionBrowserSourceMaps: false, // never ship readable source code to the browser
};
export default nextConfig;
