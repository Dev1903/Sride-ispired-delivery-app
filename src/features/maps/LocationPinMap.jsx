'use client';

import { useEffect, useState } from "react";
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";

const DEFAULT_CENTER = [22.5726, 88.3639];

function PinClickHandler({ onChoose, onPinChange }) {
  useMapEvents({
    click(event) {
      const coordinates = [event.latlng.lng, event.latlng.lat];
      onPinChange(coordinates);
      onChoose(coordinates);
    },
  });
  return null;
}

function CurrentLocationMarker({ currentCoordinates, hasSelectedPin }) {
  const map = useMap();
  const [detectedLocation, setDetectedLocation] = useState(null);
  const currentLongitude = currentCoordinates?.length === 2 ? Number(currentCoordinates[0]) : null;
  const currentLatitude = currentCoordinates?.length === 2 ? Number(currentCoordinates[1]) : null;
  const displayedLocation = currentLatitude !== null && currentLongitude !== null
    ? [currentLatitude, currentLongitude]
    : detectedLocation;

  useEffect(() => {
    if (currentLatitude !== null && currentLongitude !== null) {
      if (!hasSelectedPin) map.setView([currentLatitude, currentLongitude], 15, { animate: false });
      return undefined;
    }
    if (!navigator.geolocation) return undefined;
    let cancelled = false;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (cancelled) return;
        const point = [coords.latitude, coords.longitude];
        setDetectedLocation(point);
        if (!hasSelectedPin) map.setView(point, 15, { animate: false });
      },
      () => {},
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
    return () => { cancelled = true; };
  }, [currentLatitude, currentLongitude, hasSelectedPin, map]);

  if (!displayedLocation) return null;
  return (
    <>
      <CircleMarker center={displayedLocation} radius={15} pathOptions={{ color: "#1688e5", weight: 1, fillColor: "#1688e5", fillOpacity: 0.16 }} />
      <CircleMarker center={displayedLocation} radius={7} pathOptions={{ color: "#fff", weight: 3, fillColor: "#1688e5", fillOpacity: 1 }} />
    </>
  );
}

export default function LocationPinMap({ coordinates, currentCoordinates, onChoose }) {
  const [selectedPin, setSelectedPin] = useState(coordinates || null);
  const hasSelectedPin = coordinates?.length === 2;
  const gpsCenter = currentCoordinates?.length === 2
    ? [Number(currentCoordinates[1]), Number(currentCoordinates[0])]
    : null;
  const center = hasSelectedPin
    ? [coordinates[1], coordinates[0]]
    : gpsCenter || DEFAULT_CENTER;

  return (
    <MapContainer
      center={center}
      zoom={hasSelectedPin ? 16 : gpsCenter ? 15 : 12}
      scrollWheelZoom
      className="location-pin-map"
      aria-label="Select exact pickup or delivery point"
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
      />
      <CurrentLocationMarker currentCoordinates={currentCoordinates} hasSelectedPin={hasSelectedPin} />
      <PinClickHandler onChoose={onChoose} onPinChange={setSelectedPin} />
      {selectedPin?.length === 2 && (
        <CircleMarker
          center={[selectedPin[1], selectedPin[0]]}
          radius={9}
          pathOptions={{ color: "#fff", weight: 3, fillColor: "#6956d9", fillOpacity: 1 }}
        />
      )}
    </MapContainer>
  );
}
