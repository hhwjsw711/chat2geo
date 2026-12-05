"use client";

import React, { useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { StudioBasemap16Icon } from "./studio-icons";
import {
  StudioBasemapId,
  StudioLayer,
  useStudioStore,
} from "@/stores/use-studio-store";
import type { StudioMapActions } from "./studio-ribbon";

interface StudioContentsPaneProps {
  mapActionsRef: React.MutableRefObject<StudioMapActions | null>;
}

const BASEMAP_LABELS: Record<StudioBasemapId, string> = {
  satellite: "Satellite",
  roadmap: "Streets",
  hybrid: "Hybrid",
};

function LayerCheckbox({
  id,
  checked,
  ariaLabel,
  onChange,
}: {
  id: string;
  checked: boolean;
  ariaLabel: string;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      id={id}
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      data-state={checked ? "checked" : "unchecked"}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      className="grid place-content-center peer shrink-0 cursor-pointer rounded-sm border border-foreground/40 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-foreground data-[state=checked]:text-background h-3 w-3 [&_svg]:h-2 [&_svg]:w-2"
    >
      {checked && (
        <span
          data-state="checked"
          className="grid place-content-center text-current"
          style={{ pointerEvents: "none" }}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            color="currentColor"
            className="h-2 w-2"
          >
            <path
              d="M5 14.5C5 14.5 6.5 14.5 8.5 18C8.5 18 14.0588 8.83333 19 7"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.2"
            />
          </svg>
        </span>
      )}
    </button>
  );
}

function SortableLayerRow({
  layer,
  idx,
  total,
  selected,
  mapActionsRef,
  onSelect,
  onToggleVisibility,
  onSetOpacity,
  onMove,
  onRemove,
}: {
  layer: StudioLayer;
  idx: number;
  total: number;
  selected: boolean;
  mapActionsRef: React.MutableRefObject<StudioMapActions | null>;
  onSelect: () => void;
  onToggleVisibility: () => void;
  onSetOpacity: (v: number) => void;
  onMove: (dir: "up" | "down") => void;
  onRemove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: layer.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
    zIndex: isDragging ? 20 : undefined,
  };

  const opacityPct = Math.round((layer.opacity ?? 0.85) * 100);

  return (
    <li ref={setNodeRef} style={style} className="space-y-1">
      <div
        onClick={onSelect}
        onDoubleClick={() => {
          if (layer.bbox) {
            mapActionsRef.current?.zoomToLayer(layer.bbox);
          }
        }}
        className={`group flex h-7 cursor-pointer items-center gap-1.5 rounded-sm pr-1 pl-0.5 ${
          selected ? "bg-foreground/10 font-medium" : "hover:bg-hover"
        }`}
      >
        <button
          type="button"
          aria-label={`Reorder ${layer.name}`}
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          className="flex h-5 w-3 shrink-0 cursor-grab items-center justify-center text-muted-foreground/60 hover:text-foreground active:cursor-grabbing"
          title="Drag to reorder layer"
        >
          <svg
            width="10"
            height="14"
            viewBox="0 0 10 14"
            fill="currentColor"
            aria-hidden="true"
          >
            <circle cx="3" cy="3" r="1" />
            <circle cx="7" cy="3" r="1" />
            <circle cx="3" cy="7" r="1" />
            <circle cx="7" cy="7" r="1" />
            <circle cx="3" cy="11" r="1" />
            <circle cx="7" cy="11" r="1" />
          </svg>
        </button>
        <span aria-hidden="true" className="h-4 w-4 shrink-0" />
        <LayerCheckbox
          id={`studio-layer-${layer.id}`}
          checked={layer.visible}
          ariaLabel={`Show ${layer.name}`}
          onChange={onToggleVisibility}
        />
        <span
          className="h-3 w-3 shrink-0 rounded-[3px] border border-foreground/20"
          style={{ backgroundColor: layer.color }}
        />
        <span className="flex min-w-0 flex-1 items-baseline gap-1.5 text-[13px]">
          <span className="truncate">{layer.name}</span>
          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
            {layer.featureCount}
          </span>
        </span>
        <span className="hidden items-center gap-0.5 group-hover:flex">
          {idx > 0 && (
            <button
              type="button"
              title="Move up"
              onClick={(e) => {
                e.stopPropagation();
                onMove("up");
              }}
              className="flex h-5 w-5 items-center justify-center rounded-sm text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
            >
              ↑
            </button>
          )}
          {idx < total - 1 && (
            <button
              type="button"
              title="Move down"
              onClick={(e) => {
                e.stopPropagation();
                onMove("down");
              }}
              className="flex h-5 w-5 items-center justify-center rounded-sm text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
            >
              ↓
            </button>
          )}
          <button
            type="button"
            title="Remove layer"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            className="flex h-5 w-5 items-center justify-center rounded-sm text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
          >
            ×
          </button>
        </span>
      </div>

      {selected && layer.kind !== "table" && (
        <div className="ml-8 mr-1.5 mb-1.5 rounded-md border border-border/60 bg-muted/40 px-2 py-1.5">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Opacity</span>
            <span className="tabular-nums font-medium text-foreground">
              {opacityPct}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            aria-label={`${layer.name} opacity`}
            value={opacityPct}
            onChange={(e) => onSetOpacity(Number(e.target.value) / 100)}
            className="mt-1 h-1.5 w-full cursor-pointer accent-foreground"
          />
          {layer.raster?.legend && layer.raster.legend.length > 0 && (
            <div className="mt-1.5 space-y-0.5 border-t border-border/50 pt-1">
              {layer.raster.legend.slice(0, 6).map((entry) => (
                <div
                  key={entry.label}
                  className="flex items-center justify-between gap-1.5 text-[10px]"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-[2px] border border-black/15"
                      style={{ backgroundColor: entry.color }}
                    />
                    <span className="truncate text-foreground/85">
                      {entry.label}
                    </span>
                  </span>
                  {entry.share && (
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {entry.share}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export default function StudioContentsPane({
  mapActionsRef,
}: StudioContentsPaneProps) {
  const [mapExpanded, setMapExpanded] = useState(true);

  const setContentsOpen = useStudioStore((s) => s.setContentsOpen);
  const basemap = useStudioStore((s) => s.basemap);
  const basemapVisible = useStudioStore((s) => s.basemapVisible);
  const setBasemapVisible = useStudioStore((s) => s.setBasemapVisible);

  const layers = useStudioStore((s) => s.layers);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const setSelectedLayerId = useStudioStore((s) => s.setSelectedLayerId);
  const toggleLayerVisibility = useStudioStore((s) => s.toggleLayerVisibility);
  const setLayerOpacity = useStudioStore((s) => s.setLayerOpacity);
  const removeLayer = useStudioStore((s) => s.removeLayer);
  const moveLayer = useStudioStore((s) => s.moveLayer);
  const reorderLayers = useStudioStore((s) => s.reorderLayers);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      reorderLayers(String(active.id), String(over.id));
    }
  };

  return (
    <section
      aria-label="Contents"
      className="flex h-full min-h-0 flex-col bg-background"
    >
      <header className="flex h-9 shrink-0 items-center gap-1 border-b border-border bg-muted/50 pr-1 pl-3">
        <h2 className="text-[13px] font-semibold">Contents</h2>
        <div className="ml-auto flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setContentsOpen(false)}
            aria-label="Close Contents"
            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none hover:bg-hover h-7 w-7 shrink-0 rounded-full text-muted-foreground hover:text-foreground [&_svg]:h-3.5 [&_svg]:w-3.5 focus-visible:ring-2 focus-visible:ring-ring"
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
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-2 pt-2 pb-3">
          <p className="px-1 pb-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            Drawing order
          </p>

          <button
            type="button"
            aria-expanded={mapExpanded}
            aria-controls="studio-contents-layers"
            onClick={() => setMapExpanded(!mapExpanded)}
            className="flex h-7 w-full cursor-pointer items-center gap-1 rounded-sm px-1.5 text-left text-[13px] font-medium outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              color="currentColor"
              className={`text-muted-foreground transition-transform duration-150 ${
                mapExpanded ? "" : "-rotate-90"
              }`}
              strokeWidth="2.2"
              stroke="currentColor"
            >
              <path
                d="M18 9.00005C18 9.00005 13.5811 15 12 15C10.4188 15 6 9 6 9"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.2"
              />
            </svg>
            Map
          </button>

          {mapExpanded && (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
              accessibility={{
                screenReaderInstructions: {
                  draggable:
                    "To pick up a draggable item, press the space bar. While dragging, use the arrow keys to move the item. Press space again to drop the item in its new position, or press escape to cancel.",
                },
              }}
            >
              <SortableContext
                items={layers.map((l) => l.id)}
                strategy={verticalListSortingStrategy}
              >
                <ul
                  id="studio-contents-layers"
                  aria-label="Layers"
                  className="mt-0.5 space-y-px"
                >
                  {layers.map((layer, idx) => (
                    <SortableLayerRow
                      key={layer.id}
                      layer={layer}
                      idx={idx}
                      total={layers.length}
                      selected={selectedLayerId === layer.id}
                      mapActionsRef={mapActionsRef}
                      onSelect={() => setSelectedLayerId(layer.id)}
                      onToggleVisibility={() => toggleLayerVisibility(layer.id)}
                      onSetOpacity={(v) => setLayerOpacity(layer.id, v)}
                      onMove={(dir) => moveLayer(layer.id, dir)}
                      onRemove={() => removeLayer(layer.id)}
                    />
                  ))}

                  {/* Verbatim Basemap row */}
                  <li className="flex h-7 items-center gap-1.5 rounded-sm pr-1 pl-0.5 hover:bg-hover">
                    <span aria-hidden="true" className="w-3 shrink-0" />
                    <span aria-hidden="true" className="h-4 w-4 shrink-0" />
                    <LayerCheckbox
                      id="studio-basemap-checkbox"
                      checked={basemapVisible}
                      ariaLabel="Show the basemap"
                      onChange={() => setBasemapVisible(!basemapVisible)}
                    />
                    <StudioBasemap16Icon />
                    <label
                      htmlFor="studio-basemap-checkbox"
                      className="flex min-w-0 flex-1 cursor-pointer items-baseline gap-1.5 text-[13px]"
                    >
                      <span>Basemap</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {BASEMAP_LABELS[basemap]}
                      </span>
                    </label>
                  </li>
                </ul>
              </SortableContext>
            </DndContext>
          )}
        </div>
      </div>
    </section>
  );
}
