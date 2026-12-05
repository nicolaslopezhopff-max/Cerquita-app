import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Fase 0: mientras construimos la app real, la portada muestra el prototipo.
  async redirects() {
    return [{ source: "/", destination: "/prototipo.html", permanent: false }];
  },
};

export default nextConfig;
