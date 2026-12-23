import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Nunito } from "next/font/google";
import { TEMOIN_PALETTE, trouverPalette } from "@/lib/palettes";
import "./globals.css";

const police = Nunito({ subsets: ["latin", "latin-ext"] });

const paletteChoisie = async () => trouverPalette((await cookies()).get(TEMOIN_PALETTE)?.value);

export const generateMetadata = async (): Promise<Metadata> => ({
  title: "Veille animation 3D",
  description: "Les postes en animation 3D publiés au Canada, avec une alerte dès qu'une offre paraît.",
  robots: { index: false },
  // Heure et batterie de l'iPhone en blanc sur les bandes sombres, en noir sur les claires.
  appleWebApp: { capable: true, title: "Veille 3D", statusBarStyle: "sombre" in (await paletteChoisie()) ? "black-translucent" : "default" },
});
export const generateViewport = async (): Promise<Viewport> => ({ width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: (await paletteChoisie()).bande });

export default async function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="fr-CA" data-palette={(await paletteChoisie()).id}><body className={police.className}>{children}</body></html>;
}
