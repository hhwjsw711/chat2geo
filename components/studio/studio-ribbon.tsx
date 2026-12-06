"use client";

import React, { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  StudioAddDataIcon,
  StudioAttributeTableIcon,
  StudioBasemapIcon,
  StudioCalculateFieldRibbonIcon,
  StudioContentsIcon,
  StudioExploreIcon,
  StudioExportLayerIcon,
  StudioFilterRibbonIcon,
  StudioFullExtentIcon,
  StudioGeoprocessingIcon,
  StudioIdentifyIcon,
  StudioJobsIcon,
  StudioProjectRibbonIcon,
  StudioResetLayoutIcon,
  StudioThemeIcon,
  StudioZoomInIcon,
  StudioZoomOutIcon,
  StudioZoomToLayerIcon,
} from "./studio-icons";
import {
  StudioBasemapId,
  StudioRibbonTab,
  useStudioStore,
} from "@/stores/use-studio-store";
import {
  exportLayerToFile,
  loadLocalFileToLayer,
} from "@/lib/studio-geoprocessing";
import { getBasemapPreviewUrl } from "@/lib/geospatial/basemap-attribution";

export interface StudioMapActions {
  zoomIn: () => void;
  zoomOut: () => void;
  fullExtent: () => void;
  zoomToLayer: (bbox?: [number, number, number, number]) => void;
}

interface StudioRibbonProps {
  mode: "full" | "embedded";
  mapActionsRef: React.MutableRefObject<StudioMapActions | null>;
}

const BASEMAP_ITEMS: Array<{
  id: StudioBasemapId;
  label: string;
  description: string;
  previewUrl: string;
}> = [
  {
    id: "satellite",
    label: "卫星影像",
    description: "航拍与卫星影像",
    previewUrl: getBasemapPreviewUrl("satellite"),
  },
  {
    id: "roadmap",
    label: "街道地图",
    description: "道路与地名标注",
    previewUrl: getBasemapPreviewUrl("roadmap"),
  },
  {
    id: "hybrid",
    label: "混合底图",
    description: "卫星影像叠加标注",
    previewUrl: getBasemapPreviewUrl("hybrid"),
  },
];

const RIBBON_CMD_BASE =
  "rounded-sm text-foreground outline-none transition-colors duration-100 hover:bg-hover active:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default aria-disabled:text-muted-foreground aria-disabled:hover:bg-transparent [&[aria-disabled='true']_svg.studio-icon]:opacity-40 [&[aria-disabled='true']_svg.studio-icon]:grayscale aria-pressed:bg-foreground/10 aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-foreground/10 aria-pressed:hover:bg-foreground/[0.12] data-[state=open]:bg-hover";

const RIBBON_LARGE_BTN = `${RIBBON_CMD_BASE} flex h-[70px] min-w-[52px] cursor-pointer flex-col items-center px-1.5 pt-1.5 pb-1`;
const RIBBON_SMALL_BTN = `${RIBBON_CMD_BASE} flex h-[22px] cursor-pointer items-center gap-1.5 px-1.5`;

function DropdownChevron() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="10"
      height="10"
      viewBox="0 0 24 24"
      fill="none"
      color="currentColor"
      className="shrink-0 text-muted-foreground"
      strokeWidth="2.2"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path
        d="M18 9.00005C18 9.00005 13.5811 15 12 15C10.4188 15 6 9 6 9"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.2"
      />
    </svg>
  );
}

function MenuCheck({ visible }: { visible: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      color="currentColor"
      className={`mt-0.5 shrink-0 text-foreground ${visible ? "opacity-100" : "opacity-0"}`}
      aria-hidden="true"
    >
      <path
        d="M5 14L8.5 17.5L19 6.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function RibbonGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full shrink-0 flex-col border-r border-border/70 px-1 last:border-r-0">
      <div className="flex flex-1 items-start pt-1">
        <div role="toolbar" aria-label={label} className="flex items-start gap-0.5">
          {children}
        </div>
      </div>
      <div className="h-4 px-1 text-center text-[11px] leading-4 whitespace-nowrap text-muted-foreground select-none">
        {label}
      </div>
    </div>
  );
}

export default function StudioRibbon({ mode, mapActionsRef }: StudioRibbonProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const ribbonTab = useStudioStore((s) => s.ribbonTab);
  const setRibbonTab = useStudioStore((s) => s.setRibbonTab);
  const ribbonCollapsed = useStudioStore((s) => s.ribbonCollapsed);
  const setRibbonCollapsed = useStudioStore((s) => s.setRibbonCollapsed);
  const mapTool = useStudioStore((s) => s.mapTool);
  const setMapTool = useStudioStore((s) => s.setMapTool);
  const mapReady = useStudioStore((s) => s.mapReady);

  const contentsOpen = useStudioStore((s) => s.contentsOpen);
  const setContentsOpen = useStudioStore((s) => s.setContentsOpen);
  const dockOpen = useStudioStore((s) => s.dockOpen);
  const setDockOpen = useStudioStore((s) => s.setDockOpen);
  const dockTab = useStudioStore((s) => s.dockTab);
  const setDockTab = useStudioStore((s) => s.setDockTab);
  const attributeTableOpen = useStudioStore((s) => s.attributeTableOpen);
  const setAttributeTableOpen = useStudioStore((s) => s.setAttributeTableOpen);
  const resetLayout = useStudioStore((s) => s.resetLayout);

  const basemap = useStudioStore((s) => s.basemap);
  const setBasemap = useStudioStore((s) => s.setBasemap);

  const layers = useStudioStore((s) => s.layers);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const addLayer = useStudioStore((s) => s.addLayer);
  const addJob = useStudioStore((s) => s.addJob);
  const openToolInDock = useStudioStore((s) => s.openToolInDock);
  const setAssetsLibraryOpen = useStudioStore((s) => s.setAssetsLibraryOpen);

  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? null;
  const hasSelectedVectorLayer = Boolean(
    selectedLayer && selectedLayer.kind === "vector"
  );
  const hasSelectedTabularOrVector = Boolean(
    selectedLayer && selectedLayer.kind !== "raster"
  );
  const hasSelectedLayer = Boolean(selectedLayer);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    let count = layers.length;
    for (const file of Array.from(files)) {
      const start = performance.now();
      try {
        const layer = await loadLocalFileToLayer(file, count);
        count += 1;
        addLayer(layer);
        addJob({
          id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: `添加 ${file.name}`,
          category: "data",
          status: "completed",
          detail: `已在浏览器本地加载 ${layer.featureCount.toLocaleString("zh-CN")} ${
            layer.kind === "table"
              ? "行记录"
              : layer.kind === "raster"
              ? "个像元"
              : "个要素"
          }`,
          createdAt: new Date().toISOString(),
          durationMs: Math.max(1, Math.round(performance.now() - start)),
          outputLayerId: layer.id,
        });
        if (layer.bbox) {
          mapActionsRef.current?.zoomToLayer(layer.bbox);
        }
      } catch (err) {
        addJob({
          id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: `添加 ${file.name}`,
          category: "data",
          status: "failed",
          detail: err instanceof Error ? err.message : "加载文件失败",
          createdAt: new Date().toISOString(),
        });
      }
    }
    e.target.value = "";
  };

  const renderAddDataButton = () => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" data-ribbon-command="" className={RIBBON_LARGE_BTN}>
          <StudioAddDataIcon />
          <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
            <span className="inline-flex items-center gap-0.5">
              添加数据
              <DropdownChevron />
            </span>
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side="bottom"
        sideOffset={2}
        className="z-[13000] w-80 rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
      >
        <div className="px-2 pt-1 pb-1.5 text-[11px] leading-4 font-medium tracking-wide text-muted-foreground uppercase">
          添加数据
        </div>
        <DropdownMenuItem
          onSelect={() => fileInputRef.current?.click()}
          className="flex cursor-pointer items-start gap-2.5 rounded-sm px-2 py-1.5 focus:bg-hover"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[13px] leading-5 font-medium">
              从本地电脑添加…
            </span>
            <span className="text-xs leading-4 text-muted-foreground">
              支持 Shapefile、GeoJSON、GeoTIFF、CSV 等格式，仅在本地处理，不会上传。
            </span>
          </span>
          <MenuCheck visible={false} />
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => setAssetsLibraryOpen(true)}
          className="flex cursor-pointer items-start gap-2.5 rounded-sm px-2 py-1.5 focus:bg-hover"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[13px] leading-5 font-medium">
              从资产库添加…
            </span>
            <span className="text-xs leading-4 text-muted-foreground">
              分析结果、上传文件与研究区（ROI）。
            </span>
          </span>
          <MenuCheck visible={false} />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const tabs: Array<{ id: StudioRibbonTab; label: string }> = [
    { id: "map", label: "地图" },
    { id: "data", label: "数据" },
    { id: "view", label: "视图" },
  ];

  const themeLabels: Record<"light" | "dark" | "system", string> = {
    light: "浅色",
    dark: "深色",
    system: "跟随系统",
  };

  return (
    <div dir="ltr" data-orientation="horizontal" className="relative z-20 shrink-0 bg-background">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        aria-label="添加数据文件"
        accept=".geojson,.json,.csv,.zip,.tif,.tiff,.asc,.kml,.gpx"
        className="hidden"
        onChange={handleFileSelected}
      />

      {/* Top Ribbon Tab Strip (h-8 = 32px) */}
      <div className="flex h-8 items-end border-b border-border px-2">
        <div
          role="tablist"
          aria-orientation="horizontal"
          aria-label="功能区"
          className="flex h-full items-end gap-0.5"
        >
          {tabs.map((tab) => {
            const active = ribbonTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-state={active ? "active" : "inactive"}
                onClick={() => {
                  setRibbonTab(tab.id);
                  if (ribbonCollapsed) setRibbonCollapsed(false);
                }}
                className="relative h-[30px] cursor-pointer rounded-t-sm px-3 text-[13px] text-muted-foreground outline-none transition-colors hover:bg-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[state=active]:font-medium data-[state=active]:text-foreground after:absolute after:inset-x-2.5 after:bottom-0 after:h-[3px] after:rounded-full after:bg-transparent data-[state=active]:after:bg-foreground"
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setRibbonCollapsed(!ribbonCollapsed)}
          aria-label={ribbonCollapsed ? "展开功能区" : "折叠功能区"}
          aria-expanded={!ribbonCollapsed}
          className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none hover:bg-hover mb-0.5 ml-auto h-7 w-7 rounded-full text-muted-foreground hover:text-foreground [&_svg]:h-3.5 [&_svg]:w-3.5 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            color="currentColor"
            className={`transition-transform duration-150 ${ribbonCollapsed ? "rotate-180" : ""}`}
            strokeWidth="2"
            stroke="currentColor"
          >
            <path
              d="M17.9998 15C17.9998 15 13.5809 9.00001 11.9998 9C10.4187 8.99999 5.99985 15 5.99985 15"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
            />
          </svg>
        </button>
      </div>

      {/* Ribbon Content Panel (h-[92px]) */}
      {!ribbonCollapsed && (
        <div className="border-b border-border bg-background">
          {ribbonTab === "map" && (
            <div
              role="tabpanel"
              data-state="active"
              className="bg-muted/50 outline-none"
            >
              <div className="flex h-[92px] overflow-x-auto overflow-y-hidden px-1">
                {/* Navigate Group */}
                <RibbonGroup label="导航">
                  <button
                    type="button"
                    data-ribbon-command=""
                    aria-disabled={!mapReady}
                    aria-pressed={mapTool === "explore"}
                    onClick={() => mapReady && setMapTool("explore")}
                    className={RIBBON_LARGE_BTN}
                  >
                    <StudioExploreIcon />
                    <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5">浏览</span>
                    </span>
                  </button>

                  <div className="flex flex-col gap-px">
                    <button
                      type="button"
                      data-ribbon-command=""
                      aria-disabled={!mapReady}
                      onClick={() => mapReady && mapActionsRef.current?.zoomIn()}
                      className={RIBBON_SMALL_BTN}
                    >
                      <StudioZoomInIcon />
                      <span className="text-xs whitespace-nowrap">放大</span>
                    </button>
                    <button
                      type="button"
                      data-ribbon-command=""
                      aria-disabled={!mapReady}
                      onClick={() => mapReady && mapActionsRef.current?.zoomOut()}
                      className={RIBBON_SMALL_BTN}
                    >
                      <StudioZoomOutIcon />
                      <span className="text-xs whitespace-nowrap">缩小</span>
                    </button>
                    <button
                      type="button"
                      data-ribbon-command=""
                      aria-disabled={!mapReady}
                      onClick={() => mapReady && mapActionsRef.current?.fullExtent()}
                      className={RIBBON_SMALL_BTN}
                    >
                      <StudioFullExtentIcon />
                      <span className="text-xs whitespace-nowrap">全图范围</span>
                    </button>
                  </div>

                  <div className="flex flex-col gap-px">
                    <button
                      type="button"
                      data-ribbon-command=""
                      aria-disabled={!selectedLayer?.bbox}
                      onClick={() => {
                        if (selectedLayer?.bbox) {
                          mapActionsRef.current?.zoomToLayer(selectedLayer.bbox);
                        }
                      }}
                      className={RIBBON_SMALL_BTN}
                    >
                      <StudioZoomToLayerIcon />
                      <span className="text-xs whitespace-nowrap">缩放至图层</span>
                    </button>
                  </div>
                </RibbonGroup>

                {/* Layer Group */}
                <RibbonGroup label="图层">
                  {renderAddDataButton()}

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild disabled={!mapReady}>
                      <button
                        type="button"
                        data-ribbon-command=""
                        aria-disabled={!mapReady}
                        className={RIBBON_LARGE_BTN}
                      >
                        <StudioBasemapIcon />
                        <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                          <span className="inline-flex items-center gap-0.5">
                            底图
                            <DropdownChevron />
                          </span>
                        </span>
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      side="bottom"
                      sideOffset={2}
                      className="z-[13000] w-80 rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
                    >
                      <div className="px-2 pt-1 pb-1.5 text-[11px] leading-4 font-medium tracking-wide text-muted-foreground uppercase">
                        底图
                      </div>
                      {BASEMAP_ITEMS.map((item) => {
                        const selected = basemap === item.id;
                        return (
                          <DropdownMenuItem
                            key={item.id}
                            onSelect={() => setBasemap(item.id)}
                            className="flex cursor-pointer items-start gap-2.5 rounded-sm px-2 py-1.5 focus:bg-hover"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              alt=""
                              width={40}
                              height={40}
                              src={item.previewUrl}
                              className="h-10 w-10 shrink-0 rounded-sm border border-border object-cover"
                            />
                            <span className="flex min-w-0 flex-1 flex-col">
                              <span className="text-[13px] leading-5 font-medium">
                                {item.label}
                              </span>
                              <span className="text-xs leading-4 text-muted-foreground">
                                {item.description}
                              </span>
                            </span>
                            <MenuCheck visible={selected} />
                          </DropdownMenuItem>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </RibbonGroup>

                {/* Inquiry Group */}
                <RibbonGroup label="查询">
                  <button
                    type="button"
                    data-ribbon-command=""
                    aria-disabled={!mapReady || layers.length === 0}
                    aria-pressed={mapTool === "identify"}
                    onClick={() =>
                      mapReady &&
                      layers.length > 0 &&
                      setMapTool(mapTool === "identify" ? "explore" : "identify")
                    }
                    className={RIBBON_LARGE_BTN}
                  >
                    <StudioIdentifyIcon />
                    <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5">识别</span>
                    </span>
                  </button>
                </RibbonGroup>
              </div>
            </div>
          )}

          {ribbonTab === "data" && (
            <div
              role="tabpanel"
              data-state="active"
              className="bg-muted/50 outline-none"
            >
              <div className="flex h-[92px] overflow-x-auto overflow-y-hidden px-1">
                {/* Add Group */}
                <RibbonGroup label="添加">{renderAddDataButton()}</RibbonGroup>

                {/* Inspect Group */}
                <RibbonGroup label="查看">
                  <button
                    type="button"
                    data-ribbon-command=""
                    aria-disabled={!hasSelectedTabularOrVector}
                    aria-pressed={attributeTableOpen && hasSelectedTabularOrVector}
                    onClick={() => {
                      if (hasSelectedTabularOrVector) {
                        setAttributeTableOpen(!attributeTableOpen);
                      }
                    }}
                    className={RIBBON_LARGE_BTN}
                  >
                    <StudioAttributeTableIcon />
                    <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5">属性表</span>
                    </span>
                  </button>
                </RibbonGroup>

                {/* Prepare Group */}
                <RibbonGroup label="数据处理">
                  <button
                    type="button"
                    data-ribbon-command=""
                    aria-disabled={!hasSelectedTabularOrVector}
                    onClick={() =>
                      hasSelectedTabularOrVector && openToolInDock("filter")
                    }
                    className={RIBBON_LARGE_BTN}
                  >
                    <StudioFilterRibbonIcon />
                    <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5">属性筛选</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    data-ribbon-command=""
                    aria-disabled={!hasSelectedTabularOrVector}
                    onClick={() =>
                      hasSelectedTabularOrVector && openToolInDock("calculate_field")
                    }
                    className={RIBBON_LARGE_BTN}
                  >
                    <StudioCalculateFieldRibbonIcon />
                    <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5">计算字段</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    data-ribbon-command=""
                    aria-disabled={!hasSelectedVectorLayer}
                    onClick={() =>
                      hasSelectedVectorLayer && openToolInDock("project")
                    }
                    className={RIBBON_LARGE_BTN}
                  >
                    <StudioProjectRibbonIcon />
                    <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5">投影转换</span>
                    </span>
                  </button>
                </RibbonGroup>

                {/* Export Group */}
                <RibbonGroup label="导出">
                  <button
                    type="button"
                    data-ribbon-command=""
                    aria-disabled={!hasSelectedLayer}
                    onClick={() => {
                      if (!selectedLayer) return;
                      try {
                        exportLayerToFile(selectedLayer);
                      } catch (err) {
                        addJob({
                          id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          title: `导出 ${selectedLayer.name}`,
                          category: "data",
                          status: "failed",
                          detail:
                            err instanceof Error
                              ? err.message
                              : "导出图层失败",
                          createdAt: new Date().toISOString(),
                        });
                        setDockOpen(true);
                        setDockTab("jobs");
                      }
                    }}
                    className={RIBBON_LARGE_BTN}
                  >
                    <StudioExportLayerIcon />
                    <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5">导出图层</span>
                    </span>
                  </button>
                </RibbonGroup>
              </div>
            </div>
          )}

          {ribbonTab === "view" && (
            <div
              role="tabpanel"
              data-state="active"
              className="bg-muted/50 outline-none"
            >
              <div className="flex h-[92px] overflow-x-auto overflow-y-hidden px-1">
                {/* Panes Group */}
                <RibbonGroup label="面板">
                  <button
                    type="button"
                    data-ribbon-command=""
                    aria-pressed={contentsOpen}
                    onClick={() => setContentsOpen(!contentsOpen)}
                    className={RIBBON_LARGE_BTN}
                  >
                    <StudioContentsIcon />
                    <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5">图层目录</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    data-ribbon-command=""
                    aria-pressed={dockOpen && dockTab === "geoprocessing"}
                    onClick={() => {
                      if (dockOpen && dockTab === "geoprocessing") {
                        setDockOpen(false);
                      } else {
                        setDockOpen(true);
                        setDockTab("geoprocessing");
                      }
                    }}
                    className={RIBBON_LARGE_BTN}
                  >
                    <StudioGeoprocessingIcon />
                    <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5">
                        地理处理
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    data-ribbon-command=""
                    aria-pressed={dockOpen && dockTab === "jobs"}
                    onClick={() => {
                      if (dockOpen && dockTab === "jobs") {
                        setDockOpen(false);
                      } else {
                        setDockOpen(true);
                        setDockTab("jobs");
                      }
                    }}
                    className={RIBBON_LARGE_BTN}
                  >
                    <StudioJobsIcon />
                    <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5">任务</span>
                    </span>
                  </button>
                </RibbonGroup>

                {/* Layout Group */}
                <RibbonGroup label="布局">
                  <button
                    type="button"
                    data-ribbon-command=""
                    onClick={() => resetLayout(mode)}
                    className={RIBBON_LARGE_BTN}
                  >
                    <StudioResetLayoutIcon />
                    <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5">重置布局</span>
                    </span>
                  </button>
                </RibbonGroup>

                {/* Appearance Group */}
                <RibbonGroup label="外观">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        data-ribbon-command=""
                        className={RIBBON_LARGE_BTN}
                      >
                        <StudioThemeIcon />
                        <span className="mt-1 flex flex-col items-center text-center text-xs leading-[14px] whitespace-nowrap">
                          <span className="inline-flex items-center gap-0.5">
                            主题
                            <DropdownChevron />
                          </span>
                        </span>
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      side="bottom"
                      className="z-[13000] w-44 rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
                    >
                      <div className="px-2 pt-1 pb-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                        主题
                      </div>
                      {(["light", "dark", "system"] as const).map((t) => (
                        <DropdownMenuItem
                          key={t}
                          onSelect={() => setTheme(t)}
                          className="flex cursor-pointer items-center justify-between rounded-sm px-2 py-1.5 text-[13px] focus:bg-hover"
                        >
                          <span>{themeLabels[t]}</span>
                          <MenuCheck visible={mounted && (theme ?? "light") === t} />
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </RibbonGroup>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
