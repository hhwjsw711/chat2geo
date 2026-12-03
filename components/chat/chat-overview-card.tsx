"use client";

import React, { useState } from "react";
import { AnalysisMapLayer } from "@/stores/use-chat-analysis-store";
import { useButtonsStore } from "@/stores/use-buttons-store";

interface ChatOverviewCardProps {
  title: string;
  projectName: string;
  messageCount: number;
  layers: AnalysisMapLayer[];
  visible: boolean;
  onOpenLayer: (layerId: string) => void;
}

export default function ChatOverviewCard({
  title,
  projectName,
  messageCount,
  layers,
  visible,
  onOpenLayer,
}: ChatOverviewCardProps) {
  const [expanded, setExpanded] = useState(true);
  const isSidebarCollapsed = useButtonsStore((s) => s.isSidebarCollapsed);

  if (!visible) return null;

  return (
    <div
      className="pointer-events-none fixed inset-y-0 right-0 z-30 cq-container transition-all duration-300 ease-in-out"
      style={{
        left: isSidebarCollapsed
          ? "var(--sidebar-collapsed-width)"
          : "var(--sidebar-expanded-width)",
      }}
    >
      <div
        className="pointer-events-auto absolute left-2 cq-68rem-block"
        style={{ top: "max(1rem, var(--notification-height, 0px))" }}
      >
        <div
          className="flex flex-col rounded-xl border transition-colors duration-200 ease-out border-[hsl(var(--sidebar-border))] bg-[hsl(var(--background-sidebar))]"
          data-state={expanded ? "open" : "closed"}
          style={{ width: "clamp(10rem, 50cqw - 24rem, 17rem)" }}
        >
          {/* Header Row */}
          <div className="flex items-center gap-1 py-1.5 pr-2 pl-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 group py-0 min-w-0">
                <span
                  className="text-sm font-medium truncate leading-tight text-foreground"
                  title={title}
                >
                  {title}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-label={expanded ? "Collapse panel" : "Expand panel"}
              aria-expanded={expanded}
              data-state={expanded ? "open" : "closed"}
              className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none h-8 w-8 shrink-0 text-muted-foreground hover:bg-transparent hover:text-foreground"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                color="currentColor"
                className={`h-4 w-4 transition-transform duration-200 ${
                  expanded ? "rotate-180" : "rotate-0"
                }`}
                strokeWidth="1.5"
                stroke="currentColor"
              >
                <path
                  d="M18 9.00005C18 9.00005 13.5811 15 12 15C10.4188 15 6 9 6 9"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.5"
                />
              </svg>
            </button>
          </div>

          {/* Collapsible Body */}
          {expanded && (
            <div className="overflow-hidden">
              <div
                aria-hidden="true"
                className="mx-3 h-px"
                style={{
                  backgroundColor: "hsl(var(--sidebar-border) / 0.5)",
                }}
              />
              <div className="custom-scrollbar max-h-[calc(100vh-7rem)] overflow-x-hidden overflow-y-auto rounded-b-xl">
                {/* Project Section */}
                <section className="px-3 py-3">
                  <header className="px-1 pb-1.5">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Project
                    </span>
                  </header>
                  <div>
                    <div
                      className="flex items-center gap-2 px-1 py-1.5"
                      title={projectName}
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        color="currentColor"
                        className="shrink-0 text-muted-foreground"
                        strokeWidth="1.5"
                        stroke="currentColor"
                      >
                        <path
                          d="M2 19V7.54902C2 6.10516 2 5.38322 2.24332 4.81647C2.5467 4.10985 3.10985 3.5467 3.81647 3.24332C4.38322 3 5.09805 3 6.54902 3H7.04311C7.64819 3 8.22075 3.27394 8.60041 3.74509L10.4175 6M10.4175 6H16C17.4001 6 18.1002 6 18.635 6.27248C19.1054 6.51217 19.4878 6.89462 19.7275 7.36502C20 7.8998 20 8.59987 20 10V11M10.4175 6H7"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M3.15802 15.5144L3.45643 14.7717C4.19029 12.9449 4.55723 12.0316 5.3224 11.5158C6.08757 11 7.07557 11 9.05157 11H17.1119C19.8004 11 21.1446 11 21.7422 11.8787C22.3397 12.7575 21.8405 14.0002 20.842 16.4856L20.5436 17.2283C19.8097 19.0551 19.4428 19.9684 18.6776 20.4842C17.9124 21 16.9244 21 14.9484 21H6.88812C4.19961 21 2.85535 21 2.25782 20.1213C1.66029 19.2425 2.15953 17.9998 3.15802 15.5144Z"
                          stroke="currentColor"
                          strokeLinejoin="round"
                          strokeWidth="1.5"
                        />
                      </svg>
                      <span className="block min-w-0 flex-1 truncate text-sm text-foreground/90">
                        {projectName}
                      </span>
                    </div>
                  </div>
                </section>

                <div
                  aria-hidden="true"
                  className="mx-3 h-px"
                  style={{
                    backgroundColor: "hsl(var(--sidebar-border) / 0.5)",
                  }}
                />

                {/* Overview Section */}
                <section className="px-3 py-3">
                  <header className="px-1 pb-1.5">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Overview
                    </span>
                  </header>
                  <div>
                    <div className="flex items-center justify-between gap-2 px-1 py-1.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          width="24"
                          height="24"
                          viewBox="0 0 24 24"
                          fill="none"
                          color="currentColor"
                          className="h-4 w-4 shrink-0 text-muted-foreground"
                          strokeWidth="1.5"
                          stroke="currentColor"
                        >
                          <path
                            d="M21.5 12C21.5 17.2467 17.2467 21.5 12 21.5C10.3719 21.5 8.8394 21.0904 7.5 20.3687C5.63177 19.362 4.37462 20.2979 3.26592 20.4658C3.09774 20.4913 2.93024 20.4302 2.80997 20.31C2.62741 20.1274 2.59266 19.8451 2.6935 19.6074C3.12865 18.5818 3.5282 16.6382 2.98341 15C2.6698 14.057 2.5 13.0483 2.5 12C2.5 6.75329 6.75329 2.5 12 2.5C17.2467 2.5 21.5 6.75329 21.5 12Z"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="1.5"
                          />
                          <path
                            d="M12.1257 12H12.0007M8.125 12H8M16.125 12H16M12.2507 12C12.2507 12.1381 12.1388 12.25 12.0007 12.25C11.8627 12.25 11.7507 12.1381 11.7507 12C11.7507 11.8619 11.8627 11.75 12.0007 11.75C12.1388 11.75 12.2507 11.8619 12.2507 12ZM8.25 12C8.25 12.1381 8.13807 12.25 8 12.25C7.86193 12.25 7.75 12.1381 7.75 12C7.75 11.8619 7.86193 11.75 8 11.75C8.13807 11.75 8.25 11.8619 8.25 12ZM16.25 12C16.25 12.1381 16.1381 12.25 16 12.25C15.8619 12.25 15.75 12.1381 15.75 12C15.75 11.8619 15.8619 11.75 16 11.75C16.1381 11.75 16.25 11.8619 16.25 12Z"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="1.5"
                          />
                        </svg>
                        <span className="truncate text-sm text-foreground/90">
                          Messages
                        </span>
                      </div>
                      <span className="text-sm tabular-nums text-foreground/70">
                        {messageCount}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 px-1 py-1.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          width="24"
                          height="24"
                          viewBox="0 0 24 24"
                          fill="none"
                          color="currentColor"
                          className="h-4 w-4 shrink-0 text-muted-foreground"
                          strokeWidth="1.5"
                          stroke="currentColor"
                        >
                          <path
                            d="M8.64298 3.14559L6.93817 3.93362C4.31272 5.14719 3 5.75397 3 6.75C3 7.74603 4.31272 8.35281 6.93817 9.56638L8.64298 10.3544C10.2952 11.1181 11.1214 11.5 12 11.5C12.8786 11.5 13.7048 11.1181 15.357 10.3544L17.0618 9.56638C19.6873 8.35281 21 7.74603 21 6.75C21 5.75397 19.6873 5.14719 17.0618 3.93362L15.357 3.14559C13.7048 2.38186 12.8786 2 12 2C11.1214 2 10.2952 2.38186 8.64298 3.14559Z"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="1.5"
                          />
                          <path
                            d="M20.788 11.0972C20.9293 11.2959 21 11.5031 21 11.7309C21 12.7127 19.6873 13.3109 17.0618 14.5072L15.357 15.284C13.7048 16.0368 12.8786 16.4133 12 16.4133C11.1214 16.4133 10.2952 16.0368 8.64298 15.284L6.93817 14.5072C4.31272 13.3109 3 12.7127 3 11.7309C3 11.5031 3.07067 11.2959 3.212 11.0972"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="1.5"
                          />
                          <path
                            d="M20.3767 16.2661C20.7922 16.5971 21 16.927 21 17.3176C21 18.2995 19.6873 18.8976 17.0618 20.0939L15.357 20.8707C13.7048 21.6236 12.8786 22 12 22C11.1214 22 10.2952 21.6236 8.64298 20.8707L6.93817 20.0939C4.31272 18.8976 3 18.2995 3 17.3176C3 16.927 3.20778 16.5971 3.62334 16.2661"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="1.5"
                          />
                        </svg>
                        <span className="truncate text-sm text-foreground/90">
                          Layers
                        </span>
                      </div>
                      <span className="text-sm tabular-nums text-foreground/70">
                        {layers.length}
                      </span>
                    </div>
                  </div>
                </section>

                {/* Layers Quick-List Section */}
                {layers.length > 0 && (
                  <>
                    <div
                      aria-hidden="true"
                      className="mx-3 h-px"
                      style={{
                        backgroundColor: "hsl(var(--sidebar-border) / 0.5)",
                      }}
                    />
                    <section className="px-3 py-3">
                      <header className="px-1 pb-1.5">
                        <span className="text-xs font-semibold text-muted-foreground">
                          Layers
                        </span>
                      </header>
                      <div>
                        <div className="custom-scrollbar -mx-1 max-h-52 overflow-y-auto overflow-x-hidden px-1">
                          <ul className="flex flex-col">
                            {layers.map((layer) => (
                              <li key={layer.id} className="w-full">
                                <button
                                  type="button"
                                  onClick={() => onOpenLayer(layer.id)}
                                  title={`${layer.name} · Click to open map`}
                                  className="flex w-full items-center gap-1.5 overflow-hidden rounded-sm px-1 py-1.5 text-left transition-colors hover:bg-[hsl(var(--hover))]"
                                >
                                  <span
                                    className="flex shrink-0 items-center justify-center"
                                    aria-hidden="true"
                                  >
                                    <svg
                                      width="22"
                                      height="22"
                                      viewBox="0 0 22 22"
                                      className="shrink-0"
                                    >
                                      <defs>
                                        <linearGradient
                                          id={`swatch-${layer.id}`}
                                          x1="0"
                                          x2="1"
                                          y1="1"
                                          y2="0"
                                        >
                                          <stop
                                            offset="0%"
                                            stopColor="#2563eb"
                                            stopOpacity="1"
                                          />
                                          <stop
                                            offset="50%"
                                            stopColor="#22c55e"
                                            stopOpacity="1"
                                          />
                                          <stop
                                            offset="100%"
                                            stopColor="#f59e0b"
                                            stopOpacity="1"
                                          />
                                        </linearGradient>
                                      </defs>
                                      <rect
                                        x="4"
                                        y="4"
                                        width="14"
                                        height="14"
                                        rx="2"
                                        fill={`url(#swatch-${layer.id})`}
                                        stroke="currentColor"
                                        strokeOpacity="0.25"
                                      />
                                    </svg>
                                  </span>
                                  <span className="block min-w-0 flex-1 truncate text-sm text-foreground/90">
                                    {layer.name}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </section>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
