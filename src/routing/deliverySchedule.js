const dayKey = (value) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};

export function isDeliveryTrackingDay(deadline, now = new Date()) {
  if (!deadline || Number.isNaN(Date.parse(deadline))) return true;
  return dayKey(deadline) <= dayKey(now);
}

export function formatDeliveryDay(deadline) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
  }).format(new Date(deadline));
}
