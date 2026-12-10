import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Recordatorios NV",
    short_name: "Recordatorios",
    description: "Tu secretaria personal: dictale qué tenés que hacer y te lo recuerda hasta que lo hagas.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#050810",
    theme_color: "#050810",
    lang: "es-AR",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Grabar recordatorio", url: "/?grabar=1", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] }],
  };
}
