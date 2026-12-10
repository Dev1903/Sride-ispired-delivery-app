const radians = (degrees) => degrees * Math.PI / 180;

function distanceMeters([lng1, lat1], [lng2, lat2]) {
  const earthRadius = 6371000;
  const deltaLat = radians(lat2 - lat1);
  const deltaLng = radians(lng2 - lng1);
  const a = Math.sin(deltaLat / 2) ** 2
    + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(deltaLng / 2) ** 2;
  return 2 * earthRadius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getRouteProgress(geometry, currentCoordinates) {
  const points = geometry?.coordinates;
  if (!Array.isArray(points) || points.length < 2 || !currentCoordinates) return null;
  const latScale = 111320;
  const cosLatitude = Math.cos(radians(currentCoordinates[1]));
  const totalLength = points.slice(1).reduce((sum, point, index) => sum + distanceMeters(points[index], point), 0);
  if (!totalLength) return null;

  let travelled = 0;
  let bestDistance = Infinity;
  let bestAlongRoute = 0;
  points.slice(1).forEach((end, index) => {
    const start = points[index];
    const segmentLength = distanceMeters(start, end);
    const startX = (start[0] - currentCoordinates[0]) * latScale * cosLatitude;
    const startY = (start[1] - currentCoordinates[1]) * latScale;
    const endX = (end[0] - currentCoordinates[0]) * latScale * cosLatitude;
    const endY = (end[1] - currentCoordinates[1]) * latScale;
    const dx = endX - startX;
    const dy = endY - startY;
    const t = Math.max(0, Math.min(1, -(startX * dx + startY * dy) / (dx * dx + dy * dy || 1)));
    const gap = Math.hypot(startX + dx * t, startY + dy * t);
    if (gap < bestDistance) {
      bestDistance = gap;
      bestAlongRoute = travelled + segmentLength * t;
    }
    travelled += segmentLength;
  });

  return {
    percent: Math.max(0, Math.min(100, Math.round(bestAlongRoute / totalLength * 100))),
    remainingKm: Math.max(0, (totalLength - bestAlongRoute) / 1000),
    offRouteKm: bestDistance / 1000,
  };
}

export function distanceBetweenCoordinatesKm(first, second) {
  return distanceMeters(first, second) / 1000;
}
