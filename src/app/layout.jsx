import Script from "next/script";
import PwaManager from "../shared/pwa/PwaManager";
import "../index.css";
import "../App.css";
import "leaflet/dist/leaflet.css";

export const metadata = {
  title: "Wayfarer — Better journeys, together",
  description: "Share journeys and deliver items along routes people are already travelling.",
  manifest: "/manifest.webmanifest",
  applicationName: "Wayfarer",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Wayfarer",
  },
  icons: {
    icon: [
      { url: "/pwa-icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/pwa-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport = {
  themeColor: "#6956d9",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://cdnjs.cloudflare.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.7.2/css/all.min.css" />
      </head>
      <body>
        <Script id="tailwind-config" strategy="beforeInteractive">{`
          window.tailwind = window.tailwind || {};
          window.tailwind.config = { darkMode: 'class', corePlugins: { preflight: false } };
        `}</Script>
        <Script src="https://cdn.tailwindcss.com" strategy="beforeInteractive" />
        <PwaManager />
        {children}
      </body>
    </html>
  );
}
