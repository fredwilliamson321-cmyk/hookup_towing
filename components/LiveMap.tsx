"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import L from "leaflet";

type Point = { lat: number; lng: number };
type PickTarget = "pickup" | "dropoff";

const iconCache = new Map<string, L.DivIcon>();

function pinIcon(color: string) {
  const cached = iconCache.get(color);
  if (cached) return cached;

  const icon = L.divIcon({
    className: "",
    html: `<div style="width:16px;height:16px;border-radius:50%;background:${color};border:2px solid white;box-shadow:0 0 0 2px rgba(0,0,0,.3)"></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
  iconCache.set(color, icon);
  return icon;
}

function pointKey(point?: Point | null) {
  if (!point) return "";
  return `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`;
}

function pointsBoundsKey(points: Point[]) {
  return points.map(pointKey).join("|");
}

function LiveMap({
  pickup,
  dropoff,
  mover,
  moverLabel = "Driver",
  activePickTarget,
  onPickPoint,
}: {
  pickup?: Point | null;
  dropoff?: Point | null;
  mover?: Point | null;
  moverLabel?: string;
  activePickTarget?: PickTarget | null;
  onPickPoint?: (target: PickTarget, point: Point) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Record<string, L.Marker>>({});
  const onPickRef = useRef<typeof onPickPoint>(onPickPoint);
  const activeTargetRef = useRef<typeof activePickTarget>(activePickTarget);
  const lastBoundsKeyRef = useRef("");
  const points = useMemo(() => [pickup, dropoff, mover].filter(Boolean) as Point[], [pickup, dropoff, mover]);

  useEffect(() => {
    onPickRef.current = onPickPoint;
    activeTargetRef.current = activePickTarget;
  }, [onPickPoint, activePickTarget]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const center = pickup || mover || { lat: 5.6037, lng: -0.187 }; // default: Accra
    const map = L.map(containerRef.current, { zoomControl: true, preferCanvas: true }).setView([center.lat, center.lng], 13);
    mapRef.current = map;
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
      updateWhenIdle: true,
      keepBuffer: 2,
    }).addTo(map);

    map.on("click", (event: L.LeafletMouseEvent) => {
      const target = activeTargetRef.current;
      if (!target || !onPickRef.current) return;
      onPickRef.current(target, { lat: event.latlng.lat, lng: event.latlng.lng });
    });

    return () => {
      Object.values(markersRef.current).forEach((marker) => marker.remove());
      markersRef.current = {};
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Map is intentionally created once. Marker updates are handled by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const currentMap = mapRef.current;
    if (!currentMap) return;
    const map = currentMap;

    function upsert(key: string, point: Point | null | undefined, color: string, label: string, draggable = false) {
      if (!point) {
        if (markersRef.current[key]) {
          markersRef.current[key].remove();
          delete markersRef.current[key];
        }
        return;
      }
      if (markersRef.current[key]) {
        markersRef.current[key].setLatLng([point.lat, point.lng]);
        markersRef.current[key].setPopupContent(label);
        if (draggable) markersRef.current[key].dragging?.enable();
        else markersRef.current[key].dragging?.disable();
      } else {
        markersRef.current[key] = L.marker([point.lat, point.lng], { icon: pinIcon(color), draggable })
          .addTo(map)
          .bindPopup(label);
      }
    }

    upsert("pickup", pickup, "#FFB627", "Pickup", Boolean(onPickPoint));
    upsert("dropoff", dropoff, "#5C6670", "Destination", Boolean(onPickPoint));
    upsert("mover", mover, "#E63946", moverLabel, false);

    const pickupMarker = markersRef.current.pickup;
    if (pickupMarker && onPickPoint) {
      pickupMarker.off("dragend");
      pickupMarker.on("dragend", () => {
        const latLng = pickupMarker.getLatLng();
        onPickPoint("pickup", { lat: latLng.lat, lng: latLng.lng });
      });
    }

    const dropoffMarker = markersRef.current.dropoff;
    if (dropoffMarker && onPickPoint) {
      dropoffMarker.off("dragend");
      dropoffMarker.on("dragend", () => {
        const latLng = dropoffMarker.getLatLng();
        onPickPoint("dropoff", { lat: latLng.lat, lng: latLng.lng });
      });
    }

    const boundsKey = pointsBoundsKey(points);
    if (boundsKey !== lastBoundsKeyRef.current) {
      lastBoundsKeyRef.current = boundsKey;
      if (points.length > 1) {
        map.fitBounds(points.map((p) => [p.lat, p.lng]) as [number, number][], { padding: [40, 40], animate: false });
      } else if (points.length === 1) {
        map.setView([points[0].lat, points[0].lng], 14, { animate: false });
      }
    }
  }, [pickup, dropoff, mover, moverLabel, onPickPoint, points]);

  return (
    <div className="relative">
      {activePickTarget && onPickPoint ? (
        <div className="absolute left-3 top-3 z-[500] rounded-full bg-asphalt/90 px-3 py-2 text-xs font-semibold text-cream shadow-lg">
          Click the map to set {activePickTarget === "pickup" ? "pickup" : "destination"}
        </div>
      ) : null}
      <div ref={containerRef} className="h-64 w-full rounded-xl border border-white/10" />
    </div>
  );
}

export default memo(LiveMap);
