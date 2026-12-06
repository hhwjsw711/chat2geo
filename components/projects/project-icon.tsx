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
  { id: "folder", label: "文件夹", Icon: Folder },
  { id: "globe", label: "全球", Icon: Globe },
  { id: "trees", label: "林业", Icon: Trees },
  { id: "leaf", label: "生态保护", Icon: Leaf },
  { id: "droplets", label: "水文", Icon: Droplets },
  { id: "flame", label: "林火", Icon: Flame },
  { id: "building", label: "城市", Icon: Building2 },
  { id: "mountain", label: "地形", Icon: Mountain },
  { id: "map", label: "制图", Icon: Map },
  { id: "satellite", label: "遥感", Icon: Satellite },
  { id: "layers", label: "GIS 图层", Icon: Layers },
  { id: "shield", label: "气候风险", Icon: Shield },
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
