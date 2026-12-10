export default function manifest() {
  return {
    id: "/",
    name: "Wayfarer — Better journeys, together",
    short_name: "Wayfarer",
    description: "Share journeys and deliver items along routes people are already travelling.",
    start_url: "/overview",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#fbfaf9",
    theme_color: "#6956d9",
    categories: ["travel", "navigation", "lifestyle"],
    icons: [
      { src: "/pwa-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
