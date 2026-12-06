import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingExcludes: {
    "/*": ["./.env", "./.env.*"],
  },
  images: {
    // En Linux la app se instala en /opt (solo lectura). El caché de imágenes
    // en disco intenta escribir ahí y genera errores EACCES; el caché en
    // memoria es suficiente para una instalación local.
    maximumDiskCacheSize: 0,
  },
};

export default nextConfig;
