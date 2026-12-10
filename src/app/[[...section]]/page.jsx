"use client";

import dynamic from "next/dynamic";

const WayfarerDashboard = dynamic(() => import("@/features/dashboard/DashboardApp.jsx"), {
  ssr: false,
  loading: () => <div className="app-loading" role="status">Loading Wayfarer…</div>,
});

export default function WorkspaceRoute() {
  return <WayfarerDashboard />;
}
