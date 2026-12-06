import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cerquita",
    short_name: "Cerquita",
    description: "Profissionais de confiança que vão até a sua casa, no seu condomínio.",
    lang: "pt-BR",
    start_url: "/",
    display: "standalone",
    background_color: "#fbf6f1",
    theme_color: "#c65d3b",
    icons: [
      { src: "/icone-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icone-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icone-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
