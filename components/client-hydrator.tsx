"use client";
import { useEffect } from "react";
import { useUserStore } from "@/stores/use-user-profile-store";
import useROIStore from "@/features/maps/stores/use-roi-store";

export interface ClientUserProfile {
  email?: string | null;
  name?: string | null;
  role?: string | null;
  organization?: string | null;
  licenseStart?: string | null;
  licenseEnd?: string | null;
}

interface ClientHydratorProps {
  userProfile: ClientUserProfile | null;
}

export default function ClientHydrator({ userProfile }: ClientHydratorProps) {
  const { setUserData, fetchAndSetUsage } = useUserStore();

  useEffect(() => {
    if (userProfile) {
      setUserData(
        userProfile.name ?? "",
        userProfile.email ?? "",
        userProfile.role ?? "",
        userProfile.organization ?? "",
        userProfile.licenseStart ?? "",
        userProfile.licenseEnd ?? ""
      );
    }
  }, [userProfile, setUserData]);

  useEffect(() => {
    fetchAndSetUsage();
    let cancelled = false;
    fetch("/api/v1/roi-geometries")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const rawItems = Array.isArray(data?.roi_geometries)
          ? data.roi_geometries
          : Array.isArray(data?.items)
          ? data.items
          : [];
        if (cancelled || rawItems.length === 0) return;
        const addRoiGeometry = useROIStore.getState().addRoiGeometry;
        const existing = useROIStore.getState().roiGeometries || [];
        const existingIds = new Set(existing.map((r) => r.id));
        const existingNames = new Set(existing.map((r) => r.name.toLowerCase()));
        for (const item of rawItems as Array<{
          id?: string;
          name?: string;
          geometry?: GeoJSON.Geometry;
          source?: string;
        }>) {
          if (!item?.id || !item?.name || !item?.geometry) continue;
          if (existingIds.has(item.id) || existingNames.has(item.name.toLowerCase())) {
            continue;
          }
          addRoiGeometry({
            id: item.id,
            name: item.name,
            geometry: item.geometry,
            source:
              item.source === "drawn"
                ? "drawn"
                : item.source === "uploaded"
                ? "attached"
                : "generated",
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fetchAndSetUsage]);

  return null;
}
