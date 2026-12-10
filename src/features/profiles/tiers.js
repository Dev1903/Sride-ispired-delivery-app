export const wayfarerTiers = [
  { code: "WFN", name: "Wayfarer Novice", min: 0, range: "Below 3.0 or not rated" },
  { code: "WFI", name: "Wayfarer Intermediate", min: 3, range: "3.0–3.9" },
  { code: "WFP", name: "Wayfarer Pro", min: 4, range: "4.0–4.7" },
  { code: "WFPM", name: "Wayfarer Pro Max", min: 4.8, range: "4.8–5.0" },
];

export function getWayfarerTier(average) {
  if (average == null) return wayfarerTiers[0];
  return [...wayfarerTiers].reverse().find((tier) => average >= tier.min) || wayfarerTiers[0];
}
