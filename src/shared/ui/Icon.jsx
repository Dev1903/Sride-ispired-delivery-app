const icons = {
  grid: "fa-table-cells-large",
  route: "fa-route",
  box: "fa-box",
  clock: "fa-clock",
  search: "fa-magnifying-glass",
  arrow: "fa-arrow-right",
  plus: "fa-plus",
  chevron: "fa-chevron-right",
  pin: "fa-location-dot",
  spark: "fa-wand-magic-sparkles",
  sparkles: "fa-wand-magic-sparkles",
  close: "fa-xmark",
  bell: "fa-bell",
  sun: "fa-sun",
  moon: "fa-moon",
  settings: "fa-gear",
  wallet: "fa-money-bill-wave",
  check: "fa-check",
  star: "fa-star",
  heart: "fa-heart",
  signout: "fa-arrow-right-from-bracket",
  camera: "fa-camera",
  gift: "fa-gift",
  book: "fa-book-open",
  info: "fa-circle-info",
  warning: "fa-circle-exclamation",
  external: "fa-arrow-up-right-from-square",
};

function Icon({ name, size = 18, className = "", ...props }) {
  const iconClass = icons[name] || icons.box;
  return <i className={`fa-solid ${iconClass} fa-fw ${className}`.trim()} style={{ fontSize: `${size}px` }} aria-hidden="true" {...props} />;
}

export default Icon;
