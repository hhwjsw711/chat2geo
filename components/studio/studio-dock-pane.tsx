"use client";

import React, { useMemo, useState } from "react";
import {
  STUDIO_TOOL_ICONS_16,
  STUDIO_TOOL_ICONS_32,
  StudioJobsEmpty32Icon,
  StudioToolbox16Icon,
} from "./studio-icons";
import {
  STUDIO_TOOLBOXES,
  STUDIO_TOOLS_BY_ID,
  StudioToolDef,
} from "@/lib/studio-tools-data";
import { StudioLayer, useStudioStore } from "@/stores/use-studio-store";
import { runClientGeoprocessing } from "@/lib/studio-geoprocessing";
import type { StudioMapActions } from "./studio-ribbon";

interface StudioDockPaneProps {
  mapActionsRef: React.MutableRefObject<StudioMapActions | null>;
}

function FolderTreeIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      color="currentColor"
      className="shrink-0 text-muted-foreground"
      strokeWidth="1.8"
      stroke="currentColor"
    >
      <path
        d="M8 7H16.75C18.8567 7 19.91 7 20.6667 7.50559C20.9943 7.72447 21.2755 8.00572 21.4944 8.33329C22 9.08996 22 10.1433 22 12.25C22 15.7612 22 17.5167 21.1573 18.7779C20.7926 19.3238 20.3238 19.7926 19.7779 20.1573C18.5167 21 16.7612 21 13.25 21H12C7.28595 21 4.92893 21 3.46447 19.5355C2 18.0711 2 15.714 2 11V7.94427C2 6.1278 2 5.21956 2.38032 4.53806C2.65142 4.05227 3.05227 3.65142 3.53806 3.38032C4.21956 3 5.1278 3 6.94427 3C8.10802 3 8.6899 3 9.19926 3.19101C10.3622 3.62712 10.8418 4.68358 11.3666 5.73313L12 7"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function TreeChevron({ expanded }: { expanded: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      color="currentColor"
      className={`shrink-0 text-muted-foreground transition-transform duration-150 ${
        expanded ? "rotate-90" : ""
      }`}
      strokeWidth="2.2"
      stroke="currentColor"
    >
      <path
        d="M9.00005 6C9.00005 6 15 10.4189 15 12C15 13.5812 9 18 9 18"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.2"
      />
    </svg>
  );
}

function compatibleLayersForTool(
  tool: StudioToolDef,
  layers: StudioLayer[]
): StudioLayer[] {
  if (tool.inputKind === "raster") {
    return layers.filter((l) => l.kind === "raster");
  }
  if (tool.inputKind === "vector_or_table") {
    return layers.filter((l) => l.kind === "vector" || l.kind === "table");
  }
  return layers.filter((l) => l.kind === "vector");
}

function ToolDetailView({
  tool,
  mapActionsRef,
}: {
  tool: StudioToolDef;
  mapActionsRef: React.MutableRefObject<StudioMapActions | null>;
}) {
  const layers = useStudioStore((s) => s.layers);
  const addLayer = useStudioStore((s) => s.addLayer);
  const addJob = useStudioStore((s) => s.addJob);
  const setActiveToolId = useStudioStore((s) => s.setActiveToolId);
  const setDockTab = useStudioStore((s) => s.setDockTab);
  const setAttributeTableOpen = useStudioStore((s) => s.setAttributeTableOpen);
  const setCrsText = useStudioStore((s) => s.setCrsText);

  const compatible = useMemo(
    () => compatibleLayersForTool(tool, layers),
    [tool, layers]
  );
  const vectorLayers = useMemo(
    () => layers.filter((l) => l.kind === "vector"),
    [layers]
  );

  const [inputLayerId, setInputLayerId] = useState<string>(
    compatible[0]?.id ?? ""
  );
  const [secondaryLayerId, setSecondaryLayerId] = useState<string>(() => {
    if (tool.id === "zonal_statistics") return vectorLayers[0]?.id ?? "";
    if (tool.id === "raster_calculator") return compatible[1]?.id ?? "";
    return compatible[1]?.id ?? compatible[0]?.id ?? "";
  });
  const [distanceMeters, setDistanceMeters] = useState<string>("500");
  const [field, setField] = useState<string>(() => {
    if (tool.id === "dissolve") return "__all__";
    if (tool.id === "calculate_field") return "computed_val";
    return compatible[0]?.fields[0] ?? "";
  });
  const [groupField, setGroupField] = useState<string>(
    tool.id === "summary_statistics" ? "__all__" : "__none__"
  );
  const [operator, setOperator] = useState<string>("=");
  const [spatialPredicate, setSpatialPredicate] = useState<
    "intersects" | "contains" | "within" | "nearest"
  >("intersects");
  const [value, setValue] = useState<string>(
    tool.id === "project" ? "EPSG:3857" : ""
  );
  const [expression, setExpression] = useState<string>(() => {
    if (tool.id === "calculate_field") return "$area_ha";
    if (tool.id === "raster_calculator") return "A * 1.5";
    return "";
  });
  const [reclassRules, setReclassRules] = useState<string>("");
  const [outputName, setOutputName] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const Icon32 = STUDIO_TOOL_ICONS_32[tool.id];
  const selectedInput =
    compatible.find((l) => l.id === inputLayerId) ?? compatible[0] ?? null;

  const secondaryPool =
    tool.id === "zonal_statistics" ? vectorLayers : compatible;
  const selectedSecondary =
    secondaryPool.find((l) => l.id === secondaryLayerId) ??
    (tool.id === "raster_calculator" ? undefined : secondaryPool[0]);

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInput) return;
    setErrorMsg(null);
    const start = performance.now();
    try {
      const output = runClientGeoprocessing({
        toolId: tool.id,
        inputLayer: selectedInput,
        secondaryLayer: selectedSecondary,
        distanceMeters: Number(distanceMeters),
        field:
          tool.id === "zonal_statistics"
            ? field || selectedSecondary?.fields[0]
            : field || selectedInput.fields[0],
        groupField,
        operator,
        spatialPredicate,
        value,
        expression,
        reclassRules,
        outputName: outputName || `${selectedInput.name}_${tool.id}`,
        existingCount: layers.length,
      });
      addLayer(output);
      if (tool.id === "project") {
        setCrsText(output.crs);
      }
      if (output.kind === "table") {
        setAttributeTableOpen(true);
      }
      addJob({
        id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: `${tool.title} (${selectedInput.name})`,
        category: "tool",
        status: "completed",
        detail: `Created ${output.name} (${output.featureCount.toLocaleString("en-US")} ${
          output.kind === "table"
            ? "rows"
            : output.kind === "raster"
            ? "cells"
            : "features"
        })`,
        createdAt: new Date().toISOString(),
        durationMs: Math.max(1, Math.round(performance.now() - start)),
        outputLayerId: output.id,
      });
      if (output.bbox) {
        mapActionsRef.current?.zoomToLayer(output.bbox);
      }
      setDockTab("jobs");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Tool execution failed");
    }
  };

  return (
    <div>
      <header className="flex items-start gap-2.5 border-b border-border/70 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setActiveToolId(null)}
          aria-label="Back to the toolboxes"
          className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none hover:bg-hover mt-1 h-7 w-7 shrink-0 rounded-full text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            color="currentColor"
            strokeWidth="2"
            stroke="currentColor"
          >
            <path
              d="M15 6C15 6 9.00001 10.4189 9 12C8.99999 13.5812 15 18 15 18"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
            />
          </svg>
        </button>

        {Icon32 && <Icon32 className="mt-0.5" />}

        <div className="min-w-0">
          <p className="text-[11px] text-muted-foreground">{tool.breadcrumb}</p>
          <h2 className="text-sm font-semibold">{tool.title}</h2>
          <p className="text-xs leading-4 text-muted-foreground">
            {tool.description}
          </p>
        </div>
      </header>

      {compatible.length === 0 ? (
        <p className="px-3 py-6 text-center text-xs leading-[18px] text-muted-foreground">
          {tool.emptyHint}
        </p>
      ) : (
        <form onSubmit={handleRun} className="space-y-3 p-3 text-xs">
          {/* Primary Input Layer */}
          <div className="space-y-1">
            <label className="font-medium text-foreground">
              {tool.id === "raster_calculator"
                ? "Raster A (Primary)"
                : tool.id === "zonal_statistics"
                ? "Value Raster"
                : "Input Layer"}
            </label>
            <select
              value={selectedInput?.id ?? ""}
              onChange={(e) => {
                setInputLayerId(e.target.value);
                const found = compatible.find((l) => l.id === e.target.value);
                if (tool.id !== "dissolve" && tool.id !== "calculate_field") {
                  setField(found?.fields[0] ?? "");
                }
              }}
              className="flex h-8 w-full rounded-md border border-input bg-input-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {compatible.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.featureCount.toLocaleString("en-US")})
                </option>
              ))}
            </select>
            {selectedInput?.kind === "raster" && selectedInput.raster && (
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {selectedInput.raster.width}×{selectedInput.raster.height} px ·
                Range {selectedInput.raster.min.toFixed(2)} –{" "}
                {selectedInput.raster.max.toFixed(2)}
              </p>
            )}
          </div>

          {/* Secondary Layer (Clip / Spatial Join / Raster Calculator / Zonal Statistics) */}
          {(tool.id === "clip" ||
            tool.id === "spatial_join" ||
            tool.id === "raster_calculator" ||
            tool.id === "zonal_statistics") && (
            <div className="space-y-1">
              <label className="font-medium text-foreground">
                {tool.id === "clip"
                  ? "Clip Polygon Layer"
                  : tool.id === "spatial_join"
                  ? "Join Features Layer"
                  : tool.id === "raster_calculator"
                  ? "Raster B (Optional)"
                  : "Zone Polygons Layer"}
              </label>
              <select
                value={secondaryLayerId}
                onChange={(e) => {
                  setSecondaryLayerId(e.target.value);
                  if (tool.id === "zonal_statistics") {
                    const found = vectorLayers.find(
                      (l) => l.id === e.target.value
                    );
                    setField(found?.fields[0] ?? "");
                  }
                }}
                className="flex h-8 w-full rounded-md border border-input bg-input-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {tool.id === "raster_calculator" && (
                  <option value="">None (single-raster expression)</option>
                )}
                {secondaryPool.length === 0 ? (
                  <option value="">No compatible layer available</option>
                ) : (
                  secondaryPool.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.featureCount.toLocaleString("en-US")})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {/* Spatial Join Predicate */}
          {tool.id === "spatial_join" && (
            <div className="space-y-1">
              <label className="font-medium text-foreground">
                Spatial Relationship
              </label>
              <select
                value={spatialPredicate}
                onChange={(e) =>
                  setSpatialPredicate(
                    e.target.value as
                      | "intersects"
                      | "contains"
                      | "within"
                      | "nearest"
                  )
                }
                className="flex h-8 w-full rounded-md border border-input bg-input-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="intersects">Intersects</option>
                <option value="contains">Contains</option>
                <option value="within">Within</option>
                <option value="nearest">Nearest feature (adds distance)</option>
              </select>
            </div>
          )}

          {/* Buffer Distance */}
          {tool.id === "buffer" && (
            <div className="space-y-1">
              <label className="font-medium text-foreground">
                Distance (metres, negative to inset polygons)
              </label>
              <input
                type="number"
                value={distanceMeters}
                onChange={(e) => setDistanceMeters(e.target.value)}
                className="flex h-8 w-full rounded-md border border-input bg-input-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          )}

          {/* Filter Field / Operator / Value */}
          {tool.id === "filter" && selectedInput && (
            <>
              <div className="space-y-1">
                <label className="font-medium text-foreground">Field</label>
                <select
                  value={field}
                  onChange={(e) => setField(e.target.value)}
                  className="flex h-8 w-full rounded-md border border-input bg-input-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {selectedInput.fields.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="font-medium text-foreground">
                    Operator
                  </label>
                  <select
                    value={operator}
                    onChange={(e) => setOperator(e.target.value)}
                    className="flex h-8 w-full rounded-md border border-input bg-input-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="=">=</option>
                    <option value="!=">!=</option>
                    <option value=">">&gt;</option>
                    <option value=">=">&gt;=</option>
                    <option value="<">&lt;</option>
                    <option value="<=">&lt;=</option>
                    <option value="contains">contains</option>
                    <option value="starts_with">starts with</option>
                    <option value="is_not_empty">not empty</option>
                  </select>
                </div>
                <div className="col-span-2 space-y-1">
                  <label className="font-medium text-foreground">Value</label>
                  <input
                    type="text"
                    value={value}
                    disabled={operator === "is_not_empty"}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="Enter value"
                    className="flex h-8 w-full rounded-md border border-input bg-input-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  />
                </div>
              </div>
            </>
          )}

          {/* Summary Statistics Fields */}
          {tool.id === "summary_statistics" && selectedInput && (
            <>
              <div className="space-y-1">
                <label className="font-medium text-foreground">
                  Metric Field
                </label>
                <select
                  value={field}
                  onChange={(e) => setField(e.target.value)}
                  className="flex h-8 w-full rounded-md border border-input bg-input-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {selectedInput.fields.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-medium text-foreground">
                  Group By Field (Optional)
                </label>
                <select
                  value={groupField}
                  onChange={(e) => setGroupField(e.target.value)}
                  className="flex h-8 w-full rounded-md border border-input bg-input-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="__all__">None (overall summary)</option>
                  {selectedInput.fields.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {/* Calculate Field */}
          {tool.id === "calculate_field" && selectedInput && (
            <>
              <div className="space-y-1">
                <label className="font-medium text-foreground">
                  Target Field Name (new or existing)
                </label>
                <input
                  type="text"
                  value={field}
                  onChange={(e) => setField(e.target.value)}
                  placeholder="e.g. density_per_ha"
                  className="flex h-8 w-full rounded-md border border-input bg-input-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-foreground">
                  Expression
                </label>
                <input
                  type="text"
                  value={expression}
                  onChange={(e) => setExpression(e.target.value)}
                  placeholder="e.g. $area_ha * 100 or round(val / 10, 2)"
                  className="flex h-8 w-full rounded-md border border-input bg-input-background px-2.5 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {["$area_ha", "$area_m2", "$perimeter_m", ...selectedInput.fields.slice(0, 4)].map(
                    (chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() =>
                          setExpression((prev) =>
                            prev ? `${prev} ${chip}` : chip
                          )
                        }
                        className="cursor-pointer rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:text-foreground"
                      >
                        {chip}
                      </button>
                    )
                  )}
                </div>
              </div>
            </>
          )}

          {/* Dissolve */}
          {tool.id === "dissolve" && selectedInput && (
            <>
              <div className="space-y-1">
                <label className="font-medium text-foreground">
                  Dissolve By Field
                </label>
                <select
                  value={field}
                  onChange={(e) => setField(e.target.value)}
                  className="flex h-8 w-full rounded-md border border-input bg-input-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="__all__">Dissolve all features into one</option>
                  {selectedInput.fields.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              {selectedInput.fields.length > 0 && (
                <div className="space-y-1">
                  <label className="font-medium text-foreground">
                    Aggregate Numeric Field (Optional)
                  </label>
                  <select
                    value={groupField}
                    onChange={(e) => setGroupField(e.target.value)}
                    className="flex h-8 w-full rounded-md border border-input bg-input-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="__none__">None</option>
                    {selectedInput.fields.map((f) => (
                      <option key={f} value={f}>
                        {f} (sum &amp; mean)
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          {/* Project CRS */}
          {tool.id === "project" && (
            <div className="space-y-1">
              <label className="font-medium text-foreground">
                Target Coordinate System
              </label>
              <select
                value={value || "EPSG:3857"}
                onChange={(e) => setValue(e.target.value)}
                className="flex h-8 w-full rounded-md border border-input bg-input-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="EPSG:4326">WGS 84 Geographic (EPSG:4326)</option>
                <option value="EPSG:3857">Web Mercator (EPSG:3857)</option>
                <option value="EPSG:32610">WGS 84 / UTM zone 10N (EPSG:32610)</option>
                <option value="EPSG:32618">WGS 84 / UTM zone 18N (EPSG:32618)</option>
                <option value="EPSG:32632">WGS 84 / UTM zone 32N (EPSG:32632)</option>
                <option value="EPSG:32650">WGS 84 / UTM zone 50N (EPSG:32650)</option>
                <option value="EPSG:32722">WGS 84 / UTM zone 22S (EPSG:32722)</option>
              </select>
            </div>
          )}

          {/* Raster Calculator */}
          {tool.id === "raster_calculator" && (
            <div className="space-y-1">
              <label className="font-medium text-foreground">
                Map Algebra Expression (use A and optional B)
              </label>
              <input
                type="text"
                value={expression}
                onChange={(e) => setExpression(e.target.value)}
                placeholder="(B - A) / (B + A)"
                className="flex h-8 w-full rounded-md border border-input bg-input-background px-2.5 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <div className="flex flex-wrap gap-1 pt-0.5">
                {["(B - A) / (B + A)", "A * 1.8 + 32", "sqrt(abs(A))"].map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setExpression(preset)}
                      className="cursor-pointer rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:text-foreground"
                    >
                      {preset}
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          {/* Reclassify */}
          {tool.id === "reclassify" && (
            <div className="space-y-1">
              <label className="font-medium text-foreground">
                Range Breakpoints (min..max:class, leave blank for 4 equal bands)
              </label>
              <textarea
                rows={3}
                value={reclassRules}
                onChange={(e) => setReclassRules(e.target.value)}
                placeholder={
                  selectedInput?.raster
                    ? `${selectedInput.raster.min.toFixed(0)}..${(
                        (selectedInput.raster.min + selectedInput.raster.max) /
                        2
                      ).toFixed(0)}:1\n${(
                        (selectedInput.raster.min + selectedInput.raster.max) /
                        2
                      ).toFixed(0)}..${selectedInput.raster.max.toFixed(0)}:2`
                    : "0..100:1\n100..250:2\n250..500:3"
                }
                className="w-full rounded-md border border-input bg-input-background p-2 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          )}

          {/* Zonal Statistics Zone Field */}
          {tool.id === "zonal_statistics" &&
            selectedSecondary &&
            selectedSecondary.fields.length > 0 && (
              <div className="space-y-1">
                <label className="font-medium text-foreground">
                  Zone Label Field
                </label>
                <select
                  value={field}
                  onChange={(e) => setField(e.target.value)}
                  className="flex h-8 w-full rounded-md border border-input bg-input-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {selectedSecondary.fields.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            )}

          {/* Output Layer Name */}
          <div className="space-y-1">
            <label className="font-medium text-foreground">
              Output Layer Name
            </label>
            <input
              type="text"
              value={outputName}
              onChange={(e) => setOutputName(e.target.value)}
              placeholder={`${selectedInput?.name ?? "output"}_${tool.id}`}
              className="flex h-8 w-full rounded-md border border-input bg-input-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {errorMsg && (
            <p className="rounded-sm bg-destructive/10 px-2.5 py-1.5 text-destructive">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            className="btn-gradient inline-flex h-8 w-full cursor-pointer items-center justify-center rounded-full px-4 text-xs font-medium text-background"
          >
            Run
          </button>
        </form>
      )}
    </div>
  );
}

export default function StudioDockPane({ mapActionsRef }: StudioDockPaneProps) {
  const dockTab = useStudioStore((s) => s.dockTab);
  const setDockTab = useStudioStore((s) => s.setDockTab);
  const setDockOpen = useStudioStore((s) => s.setDockOpen);
  const activeToolId = useStudioStore((s) => s.activeToolId);
  const setActiveToolId = useStudioStore((s) => s.setActiveToolId);
  const layers = useStudioStore((s) => s.layers);
  const jobs = useStudioStore((s) => s.jobs);
  const setSelectedLayerId = useStudioStore((s) => s.setSelectedLayerId);

  const [toolSearch, setToolSearch] = useState("");
  const [expandedToolboxes, setExpandedToolboxes] = useState<
    Record<string, boolean>
  >({
    analysis: true,
    "data-management": true,
    "raster-analysis": true,
  });
  const [expandedToolsets, setExpandedToolsets] = useState<
    Record<string, boolean>
  >({});

  const normalizedQuery = toolSearch.trim().toLowerCase();
  const activeTool = activeToolId ? STUDIO_TOOLS_BY_ID[activeToolId] ?? null : null;

  const filteredToolboxes = useMemo(() => {
    if (!normalizedQuery) return STUDIO_TOOLBOXES;
    return STUDIO_TOOLBOXES.map((tb) => ({
      ...tb,
      toolsets: tb.toolsets
        .map((ts) => ({
          ...ts,
          toolIds: ts.toolIds.filter((id) => {
            const t = STUDIO_TOOLS_BY_ID[id];
            return (
              t &&
              (t.title.toLowerCase().includes(normalizedQuery) ||
                t.description.toLowerCase().includes(normalizedQuery) ||
                ts.label.toLowerCase().includes(normalizedQuery) ||
                tb.label.toLowerCase().includes(normalizedQuery))
            );
          }),
        }))
        .filter((ts) => ts.toolIds.length > 0),
    })).filter((tb) => tb.toolsets.length > 0);
  }, [normalizedQuery]);

  const toggleToolbox = (id: string) =>
    setExpandedToolboxes((prev) => ({ ...prev, [id]: !prev[id] }));
  const toggleToolset = (id: string) =>
    setExpandedToolsets((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <section
      aria-label="Geoprocessing and Jobs"
      className="flex h-full min-h-0 flex-col bg-background"
      dir="ltr"
      data-orientation="horizontal"
    >
      {/* Dock Header */}
      <div className="flex h-9 shrink-0 items-center border-b border-border bg-muted/50 pr-1 pl-1.5">
        <div
          role="tablist"
          aria-orientation="horizontal"
          aria-label="Dock"
          className="inline-flex items-center justify-center border border-border bg-muted text-muted-foreground h-7 min-w-0 rounded-lg p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={dockTab === "geoprocessing"}
            data-state={dockTab === "geoprocessing" ? "active" : "inactive"}
            onClick={() => setDockTab("geoprocessing")}
            className="inline-flex cursor-pointer items-center justify-center whitespace-nowrap font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-[state=active]:bg-background data-[state=active]:text-foreground gap-1.5 rounded-md border border-transparent data-[state=active]:border-foreground/[0.12] data-[state=active]:shadow-none dark:data-[state=active]:bg-foreground/10 data-[state=inactive]:hover:bg-foreground/5 data-[state=inactive]:hover:text-foreground h-full px-2.5 py-0 text-[13px]"
          >
            Geoprocessing
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={dockTab === "jobs"}
            data-state={dockTab === "jobs" ? "active" : "inactive"}
            onClick={() => setDockTab("jobs")}
            className="inline-flex cursor-pointer items-center justify-center whitespace-nowrap font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-[state=active]:bg-background data-[state=active]:text-foreground gap-1.5 rounded-md border border-transparent data-[state=active]:border-foreground/[0.12] data-[state=active]:shadow-none dark:data-[state=active]:bg-foreground/10 data-[state=inactive]:hover:bg-foreground/5 data-[state=inactive]:hover:text-foreground h-full px-2.5 py-0 text-[13px]"
          >
            Jobs
            {jobs.length > 0 && (
              <span className="rounded-full bg-foreground/10 px-1.5 text-[11px] tabular-nums">
                {jobs.length}
              </span>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setDockOpen(false)}
          aria-label="Close the dock"
          className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none hover:bg-hover h-7 w-7 shrink-0 rounded-full text-muted-foreground hover:text-foreground [&_svg]:h-3.5 [&_svg]:w-3.5 focus-visible:ring-2 focus-visible:ring-ring my-auto ml-auto"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            color="currentColor"
            strokeWidth="2"
            stroke="currentColor"
          >
            <path
              d="M18 6L6.00081 17.9992M17.9992 18L6 6.00085"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
            />
          </svg>
        </button>
      </div>

      {/* Geoprocessing Tab Panel */}
      {dockTab === "geoprocessing" && (
        <div
          role="tabpanel"
          data-state="active"
          className="mt-0 min-h-0 flex-1 overflow-y-auto"
        >
          {activeTool ? (
            <ToolDetailView
              key={activeTool.id}
              tool={activeTool}
              mapActionsRef={mapActionsRef}
            />
          ) : (
            <div className="px-2 py-2">
              <label htmlFor="studio-find-tool" className="sr-only">
                Find a tool
              </label>
              <div className="relative px-1">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    color="currentColor"
                    className="h-4 w-4"
                  >
                    <path
                      d="M17 17L21 21"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M19 11C19 6.58172 15.4183 3 11 3C6.58172 3 3 6.58172 3 11C3 15.4183 6.58172 19 11 19C15.4183 19 19 15.4183 19 11Z"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.5"
                    />
                  </svg>
                </span>
                <input
                  id="studio-find-tool"
                  type="search"
                  value={toolSearch}
                  onChange={(e) => setToolSearch(e.target.value)}
                  placeholder="Find a tool"
                  className="flex w-full rounded-md border border-input bg-input-background text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 h-8 px-2.5 py-1 text-[13px] pl-9"
                />
              </div>

              <ul role="tree" aria-label="Toolboxes" className="mt-2">
                {filteredToolboxes.map((tb) => {
                  const tbOpen = normalizedQuery
                    ? true
                    : Boolean(expandedToolboxes[tb.id]);
                  return (
                    <li
                      key={tb.id}
                      role="treeitem"
                      aria-level={1}
                      aria-expanded={tbOpen}
                      aria-selected={false}
                      data-node={tb.id}
                      className="outline-none"
                    >
                      <div
                        onClick={() => toggleToolbox(tb.id)}
                        className="flex h-7 cursor-pointer items-center gap-1.5 rounded-sm pr-2 text-[13px] hover:bg-hover"
                        style={{ paddingLeft: 4 }}
                      >
                        <TreeChevron expanded={tbOpen} />
                        <StudioToolbox16Icon />
                        <span className="truncate font-medium">{tb.label}</span>
                      </div>

                      {tbOpen && (
                        <ul role="group">
                          {tb.toolsets.map((ts) => {
                            const tsOpen = normalizedQuery
                              ? true
                              : Boolean(expandedToolsets[ts.id]);
                            return (
                              <li
                                key={ts.id}
                                role="treeitem"
                                aria-level={2}
                                aria-expanded={tsOpen}
                                aria-selected={false}
                                data-node={ts.id}
                                className="outline-none"
                              >
                                <div
                                  onClick={() => toggleToolset(ts.id)}
                                  className="flex h-7 cursor-pointer items-center gap-1.5 rounded-sm pr-2 text-[13px] hover:bg-hover"
                                  style={{ paddingLeft: 20 }}
                                >
                                  <TreeChevron expanded={tsOpen} />
                                  <FolderTreeIcon />
                                  <span className="truncate">{ts.label}</span>
                                  <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">
                                    {ts.toolIds.length}
                                  </span>
                                </div>

                                {tsOpen && (
                                  <ul role="group">
                                    {ts.toolIds.map((toolId) => {
                                      const tool = STUDIO_TOOLS_BY_ID[toolId];
                                      if (!tool) return null;
                                      const Icon16 = STUDIO_TOOL_ICONS_16[tool.id];
                                      const hasCompatible =
                                        compatibleLayersForTool(tool, layers)
                                          .length > 0;
                                      return (
                                        <li
                                          key={tool.id}
                                          role="treeitem"
                                          aria-level={3}
                                          aria-selected={false}
                                          data-node={tool.node}
                                          className="outline-none"
                                        >
                                          <div
                                            onClick={() =>
                                              setActiveToolId(tool.id)
                                            }
                                            className="flex h-7 cursor-pointer items-center gap-1.5 rounded-sm pr-2 text-[13px] hover:bg-hover"
                                            style={{ paddingLeft: 36 }}
                                          >
                                            <span className="flex min-w-0 flex-1 items-center gap-1.5 pl-[18px]">
                                              {Icon16 && <Icon16 />}
                                              <span
                                                className={`truncate ${
                                                  hasCompatible
                                                    ? "text-foreground"
                                                    : "text-muted-foreground"
                                                }`}
                                              >
                                                {tool.title}
                                              </span>
                                            </span>
                                          </div>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}

                {filteredToolboxes.length === 0 && (
                  <li className="px-3 py-6 text-center text-xs text-muted-foreground">
                    No matching tools found.
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Jobs Tab Panel */}
      {dockTab === "jobs" && (
        <div
          role="tabpanel"
          data-state="active"
          className="mt-0 min-h-0 flex-1 overflow-y-auto"
        >
          {jobs.length === 0 ? (
            <div className="flex flex-col items-center px-6 pt-10 pb-6 text-center">
              <StudioJobsEmpty32Icon />
              <p className="mt-3 text-[13px] font-semibold">No jobs yet</p>
              <p className="mt-1 max-w-[240px] text-xs leading-[18px] text-muted-foreground">
                Files you add and tools you run appear here with their progress
                and results. They run on this computer, in this browser.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border p-2">
              {jobs.map((job) => (
                <li
                  key={job.id}
                  onClick={() => {
                    if (job.outputLayerId) setSelectedLayerId(job.outputLayerId);
                  }}
                  className="cursor-pointer rounded-sm px-2.5 py-2 hover:bg-hover"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-medium">
                      {job.title}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                        job.status === "completed"
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : job.status === "failed"
                          ? "bg-destructive/15 text-destructive"
                          : "bg-amber-500/15 text-amber-600"
                      }`}
                    >
                      {job.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {job.detail}
                  </p>
                  {job.durationMs != null && (
                    <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                      {job.durationMs} ms
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
