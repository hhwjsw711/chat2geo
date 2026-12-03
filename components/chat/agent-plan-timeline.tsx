"use client";

import React, { useEffect, useState } from "react";
import { AgentPlanStep, ToolProgressItem } from "@/stores/use-chat-analysis-store";

interface AgentPlanTimelineProps {
  messageId: string;
  status: "streaming" | "completed";
  workedLabel: string;
  elapsedSeconds: number;
  plan: AgentPlanStep[];
  commentary: string;
  tools: ToolProgressItem[];
  isThinking?: boolean;
  defaultExpanded?: boolean;
}

export default function AgentPlanTimeline({
  messageId,
  status,
  workedLabel,
  elapsedSeconds,
  plan,
  commentary,
  tools,
  isThinking = false,
  defaultExpanded = false,
}: AgentPlanTimelineProps) {
  const [expanded, setExpanded] = useState(
    status === "streaming" ? true : defaultExpanded
  );

  useEffect(() => {
    if (status === "streaming" || defaultExpanded) {
      setExpanded(true);
    } else {
      setExpanded(false);
    }
  }, [status, defaultExpanded]);

  const bodyId = `narrative-activity-body-${messageId}`;

  return (
    <div className="flex justify-center w-full mb-4 mt-4 fade-in-only">
      <div className="relative ml-4 mt-3 w-full max-w-[25.5rem] md:max-w-lg lg:max-w-[38.75rem] xl:max-w-[45rem]">
        <div
          data-testid={`narrative-activity-container-${messageId}`}
          className="w-full z-10"
        >
          {/* Toggle Button: Working… Xs | Worked for 1m 44s */}
          <button
            type="button"
            data-testid="narrative-activity-toggle"
            aria-expanded={expanded}
            aria-controls={bodyId}
            onClick={() => setExpanded((prev) => !prev)}
            className="group flex max-w-full cursor-pointer select-none items-center gap-1.5"
          >
            <span className="truncate text-sm font-medium text-foreground/60 transition-colors group-hover:text-foreground/90">
              {status === "streaming" ? "Working…" : workedLabel}
            </span>
            {status === "streaming" && (
              <span
                data-testid="narrative-working-elapsed"
                aria-label="Elapsed time"
                className="shrink-0 text-xs tabular-nums text-foreground/40"
              >
                {elapsedSeconds}s
              </span>
            )}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              color="currentColor"
              className={`h-3.5 w-3.5 shrink-0 text-foreground/40 transition-transform duration-200 ${
                expanded ? "rotate-90" : "rotate-0"
              }`}
            >
              <path
                d="M9.00005 6C9.00005 6 15 10.4189 15 12C15 13.5812 9 18 9 18"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.5"
              />
            </svg>
          </button>

          {/* Collapsible Execution Body */}
          {expanded && (
            <div id={bodyId} className="mt-2.5 flex flex-col gap-2">
              {/* PLAN Stepper Rail */}
              {plan.length > 0 && (
                <div className="w-full max-w-[12.5rem] md:max-w-[15.625rem] lg:max-w-[18.75rem] xl:max-w-[21.875rem] rounded-lg bg-transparent px-2.5 py-2 mb-1">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-foreground/40">
                    Plan
                  </span>
                  <div className="mt-1.5 ml-2">
                    <div className="flex flex-col">
                      {plan.map((step) => {
                        const isCompleted = step.status === "completed";
                        return (
                          <div
                            key={step.id}
                            className="flex items-start gap-2 py-1 -ml-2"
                          >
                            <div className="relative w-4 shrink-0 self-stretch">
                              {isCompleted ? (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="absolute -top-1 left-2 h-1.5 w-px bg-foreground/10"
                                  />
                                  <span
                                    aria-hidden="true"
                                    className="absolute top-[1.125rem] -bottom-1 left-2 w-px bg-foreground/10"
                                  />
                                </>
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className="absolute -inset-y-1 left-2 w-px bg-foreground/10"
                                />
                              )}
                              <div className="relative flex h-5 items-center justify-center">
                                {isCompleted ? (
                                  <span
                                    data-testid={`step-check-${step.id}`}
                                    className="flex items-center justify-center"
                                  >
                                    <svg
                                      xmlns="http://www.w3.org/2000/svg"
                                      width="24"
                                      height="24"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      color="currentColor"
                                      className="h-3 w-3 text-foreground/50"
                                      strokeWidth="2.5"
                                      stroke="currentColor"
                                    >
                                      <path
                                        d="M5 14.5C5 14.5 6.5 14.5 8.5 18C8.5 18 14.0588 8.83333 19 7"
                                        stroke="currentColor"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        strokeWidth="2.5"
                                      />
                                    </svg>
                                  </span>
                                ) : (
                                  <div
                                    data-testid={`step-indicator-${step.id}`}
                                    className="w-1.5 h-1.5 rounded-full transition-all duration-200 border border-foreground/20 bg-transparent"
                                  />
                                )}
                              </div>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="min-w-0">
                                <p
                                  className={`text-sm font-normal transition-all duration-200 cursor-pointer leading-normal hover:text-foreground truncate ${
                                    isCompleted
                                      ? "text-foreground/80"
                                      : "text-muted-foreground"
                                  }`}
                                >
                                  {step.label}
                                </p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Intermediate Commentary */}
              {commentary && (
                <div className="px-1">
                  <div className="space-y-4 whitespace-normal text-sm leading-relaxed text-foreground">
                    <p>{commentary}</p>
                  </div>
                </div>
              )}

              {/* Tool Progress Rows */}
              {tools.map((tool) => (
                <div
                  key={tool.id}
                  data-testid={`tool-progress-box-${tool.id}`}
                  className="w-full min-w-0 py-2.5"
                >
                  <div
                    data-testid={`tool-progress-title-${tool.id}`}
                    className="flex w-full min-w-0 items-center gap-2 px-1 max-w-[23.75rem] md:max-w-[30rem] lg:max-w-[36.25rem] xl:max-w-[42.5rem]"
                  >
                    {tool.icon === "pin" ? (
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        color="currentColor"
                        className="h-3.5 w-3.5 shrink-0 text-foreground/50"
                        strokeWidth="2"
                        stroke="currentColor"
                      >
                        <path
                          d="M13.6177 21.367C13.1841 21.773 12.6044 22 12.0011 22C11.3978 22 10.8182 21.773 10.3845 21.367C6.41302 17.626 1.09076 13.4469 3.68627 7.37966C5.08963 4.09916 8.45834 2 12.0011 2C15.5439 2 18.9126 4.09916 20.316 7.37966C22.9082 13.4393 17.599 17.6389 13.6177 21.367Z"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                        <path
                          d="M15.5 11C15.5 12.933 13.933 14.5 12 14.5C10.067 14.5 8.5 12.933 8.5 11C8.5 9.067 10.067 7.5 12 7.5C13.933 7.5 15.5 9.067 15.5 11Z"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                      </svg>
                    ) : tool.icon === "document" ? (
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        color="currentColor"
                        className="h-3.5 w-3.5 shrink-0 text-foreground/50"
                        strokeWidth="2"
                        stroke="currentColor"
                      >
                        <path
                          d="M7 18H17M7 14H17M7 10H11M13 2.5V6C13 7.10457 13.8954 8 15 8H18.5M19 22H5C3.89543 22 3 21.1046 3 20V4C3 2.89543 3.89543 2 5 2H13.5858C14.1162 2 14.6249 2.21071 15 2.58579L20.4142 8C20.7893 8.37507 21 8.88378 21 9.41421V20C21 21.1046 20.1046 22 19 22Z"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                        />
                      </svg>
                    ) : (
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        color="currentColor"
                        className="h-3.5 w-3.5 shrink-0 text-foreground/50"
                        strokeWidth="2"
                        stroke="currentColor"
                      >
                        <path
                          d="M12 22C6.47715 22 2 17.5228 2 12C2 9.20746 3.14465 6.68227 4.99037 4.86802M12 22C11.037 21.2864 11.1907 20.4555 11.6738 19.6247C12.4166 18.3474 12.4166 18.3474 12.4166 16.6444C12.4166 14.9414 13.4286 14.1429 17 14.8571C18.6047 15.1781 19.7741 12.9609 21.8573 13.693M12 22C16.9458 22 21.053 18.4096 21.8573 13.693M21.8573 13.693C21.9511 13.1427 22 12.5771 22 12C22 7.11857 18.5024 3.05405 13.8766 2.17579M13.8766 2.17579C14.3872 3.11599 14.1816 4.23551 13.1027 4.66298C11.3429 5.3603 12.6029 6.64343 11.1035 7.4356C10.1038 7.96372 8.6044 7.83152 7.10496 6.24716C6.31517 5.41264 5.83966 4.95765 4.99037 4.86802M13.8766 2.17579C13.2687 2.06039 12.6414 2 12 2C9.26969 2 6.79495 3.09421 4.99037 4.86802"
                          stroke="currentColor"
                          strokeLinejoin="round"
                          strokeWidth="2"
                        />
                      </svg>
                    )}
                    <span className="min-w-0 text-sm truncate text-foreground/80">
                      {tool.label}
                    </span>
                  </div>
                </div>
              ))}

              {/* Shimmering Thinking... indicator */}
              {status === "streaming" && isThinking && (
                <div
                  className="px-1 py-0.5"
                  data-testid="narrative-between-tools-thinking"
                >
                  <span className="block text-sm font-medium text-shimmer-loading">
                    Thinking...
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
