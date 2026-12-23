import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "Veille animation 3D", short_name: "Veille 3D", lang: "fr-CA", start_url: "/", scope: "/", display: "standalone",
    description: "Les postes en animation 3D publiés au Canada, avec une alerte dès qu'une offre paraît.",
    background_color: "#2340C8", theme_color: "#2340C8",
    icons: [
      { src: "/icone-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icone-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icone-pleine-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
