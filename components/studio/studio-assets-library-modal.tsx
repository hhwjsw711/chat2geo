"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  nextLayerColor,
  StudioLayer,
  useStudioStore,
} from "@/stores/use-studio-store";
import { useWorkspaceStore } from "@/stores/use-workspace-store";
import {
  AnalysisMapLayer,
  useChatAnalysisStore,
} from "@/stores/use-chat-analysis-store";
import useROIStore from "@/features/maps/stores/use-roi-store";
import {
  convertAnalysisLayerToStudioLayer,
  parseCsvText,
  safeBbox,
} from "@/lib/studio-geoprocessing";
import { formatCloudMimeTypeZh } from "@/lib/utils/report-labels";
import {
  ChevronDownIcon,
  CloseIcon,
  FolderIcon,
  SearchIcon,
} from "@/components/icons/georetina-icons";
import type { StudioMapActions } from "./studio-ribbon";

type AssetSourceTab = "outputs" | "uploads" | "regions" | "connected";

interface LibraryAssetItem {
  id: string;
  source: AssetSourceTab;
  name: string;
  subtitle: string;
  badge: string;
  projectId?: string;
  projectName?: string;
  createdAt?: string;
  toStudioLayer: (existingCount: number) => StudioLayer | Promise<StudioLayer>;
}

interface RemoteRoiRecord {
  id: string;
  name: string;
  source?: string;
  geometry: GeoJSON.Geometry;
  areaSqKm?: number;
  createdAt?: string;
}

interface RemoteKbDoc {
  id: string;
  name: string;
  mimeType?: string;
  sizeBytes?: number;
  updatedAt?: string;
  preview?: string;
  contentPreview?: string;
  excerpt?: string;
  content?: string;
}

const SOURCE_TABS: Array<{
  id: AssetSourceTab;
  label: string;
  emptyText: string;
}> = [
  {
    id: "outputs",
    label: "分析结果",
    emptyText: "暂无分析结果。请在对话中运行空间分析以生成图层。",
  },
  {
    id: "uploads",
    label: "上传文件",
    emptyText: "暂无已上传的空间数据或表格文件。",
  },
  {
    id: "regions",
    label: "研究区（ROI）",
    emptyText: "暂无已保存的研究区（ROI）。请先在地图上绘制研究区（ROI）。",
  },
  {
    id: "connected",
    label: "已关联账户",
    emptyText:
      "请在「集成」页面关联 ArcGIS Online、Google Drive 或 Microsoft OneDrive。",
  },
];

function formatGeometryTypeLabel(type?: string): string {
  switch (type) {
    case "Polygon":
      return "多边形";
    case "MultiPolygon":
      return "复合多边形";
    case "Point":
      return "点";
    case "MultiPoint":
      return "多点";
    case "LineString":
      return "折线";
    case "MultiLineString":
      return "多折线";
    case "GeometryCollection":
      return "几何集合";
    default:
      return type || "几何要素";
  }
}

function roiGeometryToStudioLayer(
  id: string,
  name: string,
  geometry: GeoJSON.Geometry,
  sourceLabel: string,
  existingCount: number
): StudioLayer {
  const fc: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry,
        properties: {
          name,
          source: sourceLabel,
        },
      },
    ],
  };
  return {
    id: `studio-roi-${id}`,
    name,
    kind: "vector",
    visible: true,
    opacity: 0.8,
    color: nextLayerColor(existingCount),
    featureCount: 1,
    geometryType: geometry.type,
    geojson: fc,
    fields: ["name", "source"],
    bbox: safeBbox(fc),
    crs: "EPSG:4326",
    sourceName: sourceLabel,
    addedAt: new Date().toISOString(),
  };
}

async function kbDocToStudioLayer(
  doc: RemoteKbDoc,
  existingCount: number
): Promise<StudioLayer> {
  const baseName = doc.name.replace(/\.[^.]+$/, "");
  const ext = doc.name.split(".").pop()?.toLowerCase() ?? "";
  const now = new Date().toISOString();

  // Fetch full document text from KB document endpoint for accurate GeoJSON / CSV parsing
  let fullText = doc.content ?? "";
  if (!fullText) {
    try {
      const res = await fetch(`/api/knowledge-base/documents/${encodeURIComponent(doc.id)}`);
      if (res.ok) {
        const payload = (await res.json()) as {
          document?: { content?: string; text?: string };
          content?: string;
        };
        fullText =
          payload.document?.content ??
          payload.document?.text ??
          payload.content ??
          "";
      }
    } catch {
      // fall back to preview below
    }
  }
  const textToParse =
    fullText || doc.preview || doc.contentPreview || doc.excerpt || "";

  if (
    ext === "geojson" ||
    ext === "json" ||
    (doc.mimeType?.includes("geo+json") ?? false)
  ) {
    try {
      const parsed = JSON.parse(textToParse) as
        | GeoJSON.FeatureCollection
        | GeoJSON.Feature
        | GeoJSON.Geometry;
      let fc: GeoJSON.FeatureCollection | null = null;
      if (parsed && parsed.type === "FeatureCollection" && Array.isArray(parsed.features)) {
        fc = parsed;
      } else if (parsed && parsed.type === "Feature" && parsed.geometry) {
        fc = { type: "FeatureCollection", features: [parsed] };
      } else if (parsed && "coordinates" in parsed) {
        fc = {
          type: "FeatureCollection",
          features: [{ type: "Feature", geometry: parsed, properties: {} }],
        };
      }
      if (fc && fc.features.length > 0) {
        const fieldsSet = new Set<string>();
        fc.features.slice(0, 200).forEach((f) => {
          if (f.properties) Object.keys(f.properties).forEach((k) => fieldsSet.add(k));
        });
        return {
          id: `studio-doc-${doc.id}`,
          name: baseName,
          kind: "vector",
          visible: true,
          opacity: 0.85,
          color: nextLayerColor(existingCount),
          featureCount: fc.features.length,
          geometryType: fc.features[0]?.geometry?.type ?? "Geometry",
          geojson: fc,
          fields: Array.from(fieldsSet),
          bbox: safeBbox(fc),
          crs: "EPSG:4326",
          sourceName: "知识库",
          addedAt: now,
        };
      }
    } catch {
      // fall through to table representation
    }
  }

  if (ext === "csv" || (doc.mimeType?.includes("csv") ?? false)) {
    const { headers, rows } = parseCsvText(textToParse);
    if (headers.length > 0 && rows.length > 0) {
      const latKey = headers.find((h) => /^(lat|latitude|y)$/i.test(h));
      const lngKey = headers.find((h) => /^(lon|lng|longitude|x)$/i.test(h));
      if (latKey && lngKey) {
        const features: GeoJSON.Feature[] = rows
          .filter(
            (r) => typeof r[latKey] === "number" && typeof r[lngKey] === "number"
          )
          .map((r) => ({
            type: "Feature",
            geometry: {
              type: "Point",
              coordinates: [r[lngKey] as number, r[latKey] as number],
            },
            properties: { ...r },
          }));
        if (features.length > 0) {
          const fc: GeoJSON.FeatureCollection = {
            type: "FeatureCollection",
            features,
          };
          return {
            id: `studio-doc-${doc.id}`,
            name: baseName,
            kind: "vector",
            visible: true,
            opacity: 0.9,
            color: nextLayerColor(existingCount),
            featureCount: features.length,
            geometryType: "Point",
            geojson: fc,
            rows,
            fields: headers,
            bbox: safeBbox(fc),
            crs: "EPSG:4326",
            sourceName: "知识库",
            addedAt: now,
          };
        }
      }
      return {
        id: `studio-doc-${doc.id}`,
        name: baseName,
        kind: "table",
        visible: true,
        color: nextLayerColor(existingCount),
        featureCount: rows.length,
        rows,
        fields: headers,
        crs: "Tabular",
        sourceName: "知识库",
        addedAt: now,
      };
    }
  }

  return {
    id: `studio-doc-${doc.id}`,
    name: baseName,
    kind: "table",
    visible: true,
    color: nextLayerColor(existingCount),
    featureCount: 1,
    rows: [
      {
        document: doc.name,
        type: doc.mimeType ?? "text/plain",
        size_bytes: doc.sizeBytes ?? 0,
        content: textToParse.slice(0, 2000),
      },
    ],
    fields: ["document", "type", "size_bytes", "content"],
    crs: "Tabular",
    sourceName: "知识库",
    addedAt: now,
  };
}

export default function StudioAssetsLibraryModal({
  mapActionsRef,
}: {
  mapActionsRef?: React.MutableRefObject<StudioMapActions | null>;
}) {
  const router = useRouter();
  const open = useStudioStore((s) => s.assetsLibraryOpen);
  const setOpen = useStudioStore((s) => s.setAssetsLibraryOpen);
  const studioLayers = useStudioStore((s) => s.layers);
  const addLayer = useStudioStore((s) => s.addLayer);
  const addJob = useStudioStore((s) => s.addJob);

  const projects = useWorkspaceStore((s) => s.projects);
  const integrations = useWorkspaceStore((s) => s.integrations);
  const sessions = useChatAnalysisStore((s) => s.sessions);
  const localRois = useROIStore((s) => s.roiGeometries);

  const [sourceTab, setSourceTab] = useState<AssetSourceTab>("outputs");
  const [query, setQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState<string>("all");
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [remoteRois, setRemoteRois] = useState<RemoteRoiRecord[]>([]);
  const [remoteDocs, setRemoteDocs] = useState<RemoteKbDoc[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [addingAssets, setAddingAssets] = useState(false);

  // Hydrate ROIs and Knowledge Base uploads from backend when opened
  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingRemote(true);
    Promise.allSettled([
      fetch("/api/v1/roi-geometries").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/knowledge-base/documents").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([roiRes, docRes]) => {
        if (!active) return;
        if (roiRes.status === "fulfilled" && roiRes.value) {
          const list = Array.isArray(roiRes.value.roi_geometries)
            ? roiRes.value.roi_geometries
            : Array.isArray(roiRes.value.rois)
            ? roiRes.value.rois
            : Array.isArray(roiRes.value.data)
            ? roiRes.value.data
            : [];
          setRemoteRois(
            list.filter(
              (r: RemoteRoiRecord) => r && r.id && r.geometry && r.geometry.type
            )
          );
        }
        if (docRes.status === "fulfilled" && docRes.value) {
          const docs = Array.isArray(docRes.value.documents)
            ? docRes.value.documents
            : [];
          setRemoteDocs(docs);
        }
      })
      .finally(() => {
        if (active) setLoadingRemote(false);
      });

    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  // Build real asset items across all 4 tabs
  const allAssets = useMemo<LibraryAssetItem[]>(() => {
    const items: LibraryAssetItem[] = [];

    // 1. Analysis outputs from all chat analysis sessions
    const seenLayerIds = new Set<string>();
    Object.values(sessions).forEach((session) => {
      session.layers.forEach((layer: AnalysisMapLayer) => {
        if (seenLayerIds.has(layer.id)) return;
        seenLayerIds.add(layer.id);
        items.push({
          id: `out-${layer.id}`,
          source: "outputs",
          name: layer.name,
          subtitle: `${session.projectName} · ${
            layer.kind === "vector" ? "矢量图层" : "栅格图层"
          } · ${layer.createdAt}`,
          badge: layer.geojson ? "矢量" : "栅格",
          projectId: session.projectId,
          projectName: session.projectName,
          createdAt: layer.createdAt,
          toStudioLayer: (count) =>
            convertAnalysisLayerToStudioLayer(layer, count),
        });
      });
    });

    // 2. Uploaded files (attached GeoJSON ROIs + Knowledge Base docs)
    const attachedRois = [
      ...localRois.filter((r) => r.source === "attached"),
      ...remoteRois.filter(
        (rr) =>
          rr.source === "attached" &&
          !localRois.some((lr) => lr.id === rr.id || lr.name === rr.name)
      ),
    ];
    attachedRois.forEach((roi) => {
      const geom =
        "geometry" in roi
          ? (roi.geometry as GeoJSON.Geometry)
          : (null as unknown as GeoJSON.Geometry);
      if (!geom) return;
      items.push({
        id: `upl-roi-${roi.id}`,
        source: "uploads",
        name: roi.name,
        subtitle: `已上传 GeoJSON · ${formatGeometryTypeLabel(geom.type)}`,
        badge: "GeoJSON",
        toStudioLayer: (count) =>
          roiGeometryToStudioLayer(roi.id, roi.name, geom, "已上传文件", count),
      });
    });

    remoteDocs.forEach((doc) => {
      const ext = doc.name.split(".").pop()?.toLowerCase() ?? "";
      const badge =
        ext === "geojson" || ext === "json"
          ? "GeoJSON"
          : ext === "csv"
          ? "CSV"
          : "文档";
      items.push({
        id: `upl-doc-${doc.id}`,
        source: "uploads",
        name: doc.name,
        subtitle: `知识库 · ${formatCloudMimeTypeZh(doc.mimeType)}${
          doc.sizeBytes ? ` · ${Math.max(1, Math.round(doc.sizeBytes / 1024))} KB` : ""
        }`,
        badge,
        toStudioLayer: (count) => kbDocToStudioLayer(doc, count),
      });
    });

    // 3. Regions of interest (merged local + backend, deduplicated by name/id)
    const seenRois = new Set<string>();
    const mergedRois: Array<{
      id: string;
      name: string;
      source: string;
      geometry: GeoJSON.Geometry;
    }> = [];
    for (const lr of localRois) {
      if (!lr.geometry) continue;
      seenRois.add(lr.id);
      seenRois.add(lr.name.toLowerCase());
      mergedRois.push({
        id: lr.id,
        name: lr.name,
        source: lr.source || "drawn",
        geometry: lr.geometry as GeoJSON.Geometry,
      });
    }
    for (const rr of remoteRois) {
      if (seenRois.has(rr.id) || seenRois.has(rr.name.toLowerCase())) continue;
      seenRois.add(rr.id);
      mergedRois.push({
        id: rr.id,
        name: rr.name,
        source: rr.source || "saved",
        geometry: rr.geometry,
      });
    }

    mergedRois.forEach((roi) => {
      const roiSourceLabel =
        roi.source === "drawn"
          ? "手动绘制"
          : roi.source === "attached"
          ? "已上传"
          : "已保存";
      items.push({
        id: `roi-${roi.id}`,
        source: "regions",
        name: roi.name,
        subtitle: `已保存研究区（${roiSourceLabel}）· ${formatGeometryTypeLabel(
          roi.geometry.type
        )}`,
        badge: "研究区（ROI）",
        toStudioLayer: (count) =>
          roiGeometryToStudioLayer(
            roi.id,
            roi.name,
            roi.geometry,
            "已保存研究区（ROI）",
            count
          ),
      });
    });

    return items;
  }, [sessions, localRois, remoteRois, remoteDocs]);

  const countsByTab = useMemo(() => {
    const counts: Record<AssetSourceTab, number> = {
      outputs: 0,
      uploads: 0,
      regions: 0,
      connected: 0,
    };
    for (const item of allAssets) {
      counts[item.source] += 1;
    }
    return counts;
  }, [allAssets]);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allAssets.filter((item) => {
      if (item.source !== sourceTab) return false;
      if (
        sourceTab === "outputs" &&
        projectFilter !== "all" &&
        item.projectId !== projectFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        (item.projectName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [allAssets, sourceTab, projectFilter, query]);

  const selectedItems = useMemo(
    () => allAssets.filter((item) => selectedIds[item.id]),
    [allAssets, selectedIds]
  );

  const connectedIntegrationList = useMemo(
    () =>
      Object.entries(integrations)
        .filter(([, v]) => v?.connected)
        .map(([provider, status]) => ({
          provider,
          label:
            provider === "arcgis_online"
              ? "ArcGIS Online"
              : provider === "google_drive"
              ? "Google Drive"
              : "Microsoft OneDrive",
          account: status.accountLabel || "已关联",
        })),
    [integrations]
  );

  if (!open) return null;

  const activeSource =
    SOURCE_TABS.find((t) => t.id === sourceTab) ?? SOURCE_TABS[0];
  const selectedProjectLabel =
    projectFilter === "all"
      ? "全部项目"
      : projects.find((p) => p.id === projectFilter)?.name ?? "全部项目";

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAddSelected = async () => {
    if (selectedItems.length === 0 || addingAssets) return;
    setAddingAssets(true);
    let count = studioLayers.length;
    let lastBbox: [number, number, number, number] | undefined;

    try {
      for (const item of selectedItems) {
        const start = performance.now();
        try {
          const layer = await item.toStudioLayer(count);
          count += 1;
          addLayer(layer);
          if (layer.bbox) lastBbox = layer.bbox;
          addJob({
            id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: `添加 ${item.name}`,
            category: "data",
            status: "completed",
            detail: `已从资产库加载（${layer.featureCount.toLocaleString("zh-CN")} ${
              layer.kind === "table"
                ? "行记录"
                : layer.kind === "raster"
                ? "个像元"
                : "个要素"
            }）`,
            createdAt: new Date().toISOString(),
            durationMs: Math.max(1, Math.round(performance.now() - start)),
            outputLayerId: layer.id,
          });
        } catch (err) {
          addJob({
            id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: `添加 ${item.name}`,
            category: "data",
            status: "failed",
            detail: err instanceof Error ? err.message : "加载资产失败",
            createdAt: new Date().toISOString(),
          });
        }
      }

      if (lastBbox) {
        mapActionsRef?.current?.zoomToLayer(lastBbox);
      }
      setSelectedIds({});
      setOpen(false);
    } finally {
      setAddingAssets(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[12000] flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/80"
        onClick={() => setOpen(false)}
      />

      {/* Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="studio-assets-library-title"
        aria-describedby="studio-assets-library-desc"
        data-state="open"
        className="fixed left-[50%] top-[50%] z-[12001] translate-x-[-50%] translate-y-[-50%] border bg-background shadow-lg duration-200 sm:rounded-lg flex h-[min(680px,88vh)] w-[min(960px,92vw)] max-w-none flex-col gap-0 overflow-hidden border-[hsl(var(--sidebar-border))] p-0"
        style={{ backgroundColor: "hsl(var(--background-chat-area))" }}
      >
        {/* Header */}
        <div className="flex flex-col space-y-1.5 sm:text-left px-6 pt-6 pb-4 text-left">
          <h2
            id="studio-assets-library-title"
            className="text-lg font-semibold leading-none tracking-tight"
          >
            资产库
          </h2>
          <p
            id="studio-assets-library-desc"
            className="text-sm text-muted-foreground"
          >
            将分析结果、上传文件、研究区（ROI）及已关联账户中的文件作为图层添加到地图。数据仅加载至当前浏览器，原始文件保持不变。
          </p>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 border-t border-[hsl(var(--sidebar-border))]">
          {/* Left Source Navigation */}
          <nav
            aria-label="资产库来源"
            className="w-56 shrink-0 space-y-0.5 border-r border-[hsl(var(--sidebar-border))] p-3"
          >
            {SOURCE_TABS.map((tab) => {
              const active = tab.id === sourceTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => setSourceTab(tab.id)}
                  className={`flex h-9 w-full cursor-pointer items-center gap-2 rounded-sm px-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    active
                      ? "bg-foreground/10 font-medium ring-1 ring-foreground/10 ring-inset"
                      : "hover:bg-hover"
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{tab.label}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {countsByTab[tab.id]}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Right File Browser */}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-3 px-4 py-3">
              <label htmlFor="studio-assets-search" className="sr-only">
                搜索文件
              </label>
              <div className="relative min-w-0 flex-1">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                  <SearchIcon size={16} />
                </span>
                <input
                  id="studio-assets-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="按名称、分析任务或项目搜索"
                  className="flex h-10 w-full rounded-md border border-input bg-input-background px-3 py-2 text-base text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:text-sm pl-10"
                />
              </div>

              {sourceTab === "outputs" && (
                <div className="relative w-56 shrink-0">
                  <button
                    type="button"
                    role="combobox"
                    aria-expanded={projectMenuOpen}
                    aria-controls="studio-assets-project-listbox"
                    aria-label="筛选项目"
                    onClick={() => setProjectMenuOpen(!projectMenuOpen)}
                    className="flex h-10 w-full cursor-pointer items-center justify-between rounded-md border border-input bg-input-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FolderIcon
                        size={16}
                        className="shrink-0 text-muted-foreground"
                      />
                      <span className="truncate">{selectedProjectLabel}</span>
                    </div>
                    <ChevronDownIcon size={16} className="opacity-50" />
                  </button>

                  {projectMenuOpen && (
                    <div
                      id="studio-assets-project-listbox"
                      role="listbox"
                      className="absolute right-0 top-full z-20 mt-1 w-full rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
                    >
                      <button
                        type="button"
                        role="option"
                        aria-selected={projectFilter === "all"}
                        onClick={() => {
                          setProjectFilter("all");
                          setProjectMenuOpen(false);
                        }}
                        className={`flex w-full cursor-pointer items-center rounded-sm px-2.5 py-1.5 text-left text-sm hover:bg-hover ${
                          projectFilter === "all" ? "font-medium bg-hover" : ""
                        }`}
                      >
                        全部项目
                      </button>
                      {projects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          role="option"
                          aria-selected={projectFilter === p.id}
                          onClick={() => {
                            setProjectFilter(p.id);
                            setProjectMenuOpen(false);
                          }}
                          className={`flex w-full cursor-pointer items-center rounded-sm px-2.5 py-1.5 text-left text-sm hover:bg-hover ${
                            projectFilter === p.id ? "font-medium bg-hover" : ""
                          }`}
                        >
                          <span className="truncate">{p.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto border-t border-[hsl(var(--sidebar-border))]">
              {loadingRemote && visibleItems.length === 0 ? (
                <div className="flex h-full items-center justify-center px-4 py-10 text-sm text-muted-foreground">
                  正在加载工作区资产...
                </div>
              ) : visibleItems.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 px-6 py-10 text-center text-sm text-muted-foreground">
                  {sourceTab === "connected" &&
                  connectedIntegrationList.length > 0 ? (
                    <>
                      <p className="font-medium text-foreground">
                        已关联服务：{" "}
                        {connectedIntegrationList
                          .map((c) => `${c.label} (${c.account})`)
                          .join("、")}
                      </p>
                      <p className="max-w-md text-xs text-muted-foreground">
                        您可通过「添加数据 → 从本地电脑添加」直接导入空间数据（支持 GeoJSON、Shapefile ZIP、GeoTIFF、KML、GPX、CSV），或在「集成」页面管理 OAuth 服务连接。
                      </p>
                    </>
                  ) : (
                    <p>{activeSource.emptyText}</p>
                  )}
                  {sourceTab === "connected" && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          router.push("/integrations");
                        }}
                        className="inline-flex h-8 cursor-pointer items-center rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-hover"
                      >
                        管理集成
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <ul className="divide-y divide-border/60 p-2">
                  {visibleItems.map((item) => {
                    const checked = Boolean(selectedIds[item.id]);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => toggleSelect(item.id)}
                          className={`flex w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors ${
                            checked ? "bg-foreground/10" : "hover:bg-hover"
                          }`}
                        >
                          <span
                            role="checkbox"
                            aria-checked={checked}
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? "border-foreground bg-foreground text-background"
                                : "border-foreground/35 bg-background"
                            }`}
                          >
                            {checked && (
                              <svg
                                width="10"
                                height="10"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="3"
                              >
                                <path d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-foreground">
                              {item.name}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {item.subtitle}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full border border-border bg-background/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {item.badge}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 border-t border-[hsl(var(--sidebar-border))] px-6 py-4">
          <p className="mr-2 min-w-0 flex-1 text-xs leading-[18px] text-muted-foreground">
            {selectedItems.length > 0
              ? `已选择 ${selectedItems.length} 项资产，每项将作为独立图层添加到图层目录。`
              : "选择要添加的文件，每项将作为独立图层添加到图层目录。"}
          </p>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors hover:bg-hover hover:text-accent-foreground h-9 px-3 rounded-full focus-visible:ring-2 focus-visible:ring-ring"
          >
            取消
          </button>
          <button
            type="button"
            disabled={selectedItems.length === 0 || addingAssets}
            onClick={handleAddSelected}
            className="btn-gradient inline-flex cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap text-background transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
          >
            {addingAssets
              ? "添加中..."
              : `添加${selectedItems.length > 0 ? `（${selectedItems.length}）` : ""}`}
          </button>
        </div>

        {/* Close Button */}
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="absolute right-4 top-4 cursor-pointer rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        >
          <CloseIcon size={16} />
          <span className="sr-only">关闭</span>
        </button>
      </div>
    </div>
  );
}
