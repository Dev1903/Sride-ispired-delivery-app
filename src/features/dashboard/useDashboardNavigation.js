import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { dashboardPathForTab, dashboardTabFromPath } from "./navigation.js";

export default function useDashboardNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  const [activeTab, setCurrentTab] = useState(() => dashboardTabFromPath(pathname || "/"));

  const setActiveTab = useCallback((tab) => {
    const path = dashboardPathForTab(tab);
    if (pathname === path) setCurrentTab(tab);
    else router.push(path);
  }, [pathname, router]);

  useEffect(() => {
    if (pathname === "/") {
      router.replace("/overview");
      return;
    }
    setCurrentTab(dashboardTabFromPath(pathname));
  }, [pathname, router]);

  return { activeTab, setActiveTab };
}
