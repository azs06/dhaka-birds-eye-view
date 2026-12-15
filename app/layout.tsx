import type { Metadata } from "next";
import { Anek_Bangla, Archivo, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const archivo = Archivo({ variable: "--font-display", subsets: ["latin"] });
const plexMono = IBM_Plex_Mono({ variable: "--font-mono", weight: ["400", "500", "600"], subsets: ["latin"] });
// Bengali UI and the title wordmark. Anek Bangla carries matching Latin and
// digits, so mixed-script lines stay in one face.
const anekBangla = Anek_Bangla({ variable: "--font-bangla", subsets: ["bengali", "latin"], axes: ["wdth"] });

export const metadata: Metadata = {
  title: "Bird's Eye View — Fly over Dhaka",
  description: "Take wing as a living, animated crow and explore a stylized Dhaka from above.",
  // Without an explicit icon the browser probes /favicon.ico and 404s on load.
  icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }] },
};

const TITLE_BOOT_SCRIPT = `(() => {
  try {
    const q = new URLSearchParams(location.search);
    const d = Date.now() / 86400000 - 10957.5, r = Math.PI / 180;
    const L = ((280.46 + 0.9856474 * d) % 360) * r;
    const g = ((357.528 + 0.9856003 * d) % 360) * r;
    const lam = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r;
    const eps = 23.439 * r;
    const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) / r;
    const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
    const sid = (280.46061837 + 360.98564736629 * d + 90.4165) % 360;
    const ha = (((sid - ra + 540) % 360) - 180) * r;
    const lat = 23.7715 * r;
    const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)) / r;
    const liveDay = el > -0.8;
    const sky = q.get("sky");
    const minute = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(sky) ? Number(sky.slice(0,2))*60 + Number(sky.slice(3)) : null;
    const art = minute !== null ? (minute > 324 && minute < 1122 ? "dawn" : "dusk") : sky === "dusk" || sky === "night" ? "dusk" : sky === "dawn" || sky === "noon" || sky === "golden" ? "dawn" : liveDay ? "dawn" : "dusk";
    const root = document.documentElement;
    root.dataset.js = "1";
    root.dataset.initialLiveDay = liveDay ? "1" : "0";
    root.dataset.initialArt = art;
    const birds = ["crow", "doel", "shalik", "chil", "tiya", "machhranga"];
    const reqBird = q.get("bird");
    let savedBird = null, savedLocale = null;
    try {
      savedBird = localStorage.getItem("bev-bird");
      savedLocale = localStorage.getItem("bev-locale");
    } catch {}
    root.dataset.initialBird = birds.includes(reqBird || "") ? reqBird : birds.includes(savedBird || "") ? savedBird : "crow";
    const reqLang = q.get("lang");
    const lang = reqLang === "bn" || reqLang === "en" ? reqLang : savedLocale === "bn" || savedLocale === "en" ? savedLocale : (navigator.language || "").toLowerCase().startsWith("bn") ? "bn" : "en";
    root.lang = lang;
  } catch {}
})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: TITLE_BOOT_SCRIPT }} />
      </head>
      <body className={`${archivo.variable} ${plexMono.variable} ${anekBangla.variable}`}>{children}</body>
    </html>
  );
}
