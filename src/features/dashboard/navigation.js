export const dashboardNavigation = [
  { label: "Overview", slug: "overview", icon: "grid" },
  { label: "My journeys", slug: "journeys", icon: "route" },
  { label: "Deliveries", slug: "deliveries", icon: "box" },
  { label: "Earnings", slug: "earnings", icon: "wallet" },
  { label: "History", slug: "history", icon: "clock" },
  { label: "Settings", slug: "settings", icon: "settings" },
  { label: "Safety", slug: "safety", icon: "shield" },
  { label: "Help", slug: "help", icon: "circle-question" },
];

const labelBySlug = new Map(dashboardNavigation.map(({ label, slug }) => [slug, label]));
const slugByLabel = new Map(dashboardNavigation.map(({ label, slug }) => [label, slug]));

export function dashboardTabFromPath(pathname) {
  const slug = pathname.split("/").filter(Boolean)[0] || "overview";
  return labelBySlug.get(slug) || "Overview";
}

export function dashboardPathForTab(label) {
  return `/${slugByLabel.get(label) || "overview"}`;
}
