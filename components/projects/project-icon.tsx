"use client";

import React from "react";
import {
  Building2,
  Droplets,
  Flame,
  Folder,
  Globe,
  Layers,
  Leaf,
  Map,
  Mountain,
  Satellite,
  Shield,
  Trees,
} from "lucide-react";

export const PROJECT_ICON_OPTIONS = [
  { id: "folder", label: "Folder", Icon: Folder },
  { id: "globe", label: "Globe", Icon: Globe },
  { id: "trees", label: "Forestry", Icon: Trees },
  { id: "leaf", label: "Conservation", Icon: Leaf },
  { id: "droplets", label: "Hydrology", Icon: Droplets },
  { id: "flame", label: "Wildfire", Icon: Flame },
  { id: "building", label: "Urban", Icon: Building2 },
  { id: "mountain", label: "Terrain", Icon: Mountain },
  { id: "map", label: "Mapping", Icon: Map },
  { id: "satellite", label: "Remote Sensing", Icon: Satellite },
  { id: "layers", label: "GIS Layers", Icon: Layers },
  { id: "shield", label: "Climate Risk", Icon: Shield },
] as const;

export type ProjectIconId = (typeof PROJECT_ICON_OPTIONS)[number]["id"];

export function ProjectIcon({
  iconId,
  size = 17,
  strokeWidth = 1.4,
  className = "",
}: {
  iconId?: string | null;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  const match =
    PROJECT_ICON_OPTIONS.find((item) => item.id === iconId) ??
    PROJECT_ICON_OPTIONS[0];
  const Icon = match.Icon;
  return <Icon size={size} strokeWidth={strokeWidth} className={className} />;
}
