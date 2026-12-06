"use client";

import React from "react";
import Image from "next/image";

// Deterministic 12x6 binary matrix (72 cells) matching app.georetina.ai's left branding visual
// without SSR/CSR hydration mismatch.
const BINARY_CELLS = Array.from({ length: 72 }, (_, i) => {
  const seed = (i * 2654435761) >>> 0;
  const digit = (seed % 7) > 2 ? "1" : "0";
  const delayMs = (seed % 9800) + 150;
  const durationMs = ((seed >>> 8) % 1900) + 2100;
  return { digit, delayMs, durationMs };
});

const GRID_CELLS = Array.from({ length: 64 }, (_, i) => i);

export function AuthBrandingPanel() {
  return (
    <div className="relative hidden h-full flex-col bg-muted p-10 text-white dark:border-r lg:flex overflow-hidden">
      <div className="absolute inset-0 bg-gray-950" />
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute inset-0 flex items-center justify-center">
          {/* Binary Matrix Box */}
          <div className="absolute left-[38%] top-1/2 -translate-x-1/2 -translate-y-1/2 w-[25%] h-36 border border-emerald-500/30 bg-gray-900/80 rounded-md shadow-lg shadow-emerald-900/20 overflow-hidden">
            <div className="absolute inset-0 grid grid-cols-8 grid-rows-8 opacity-20">
              {GRID_CELLS.map((idx) => (
                <div key={idx} className="border border-emerald-500/10" />
              ))}
            </div>
            <div className="absolute inset-0 text-[9px] font-mono grid grid-cols-12 grid-rows-6 overflow-hidden">
              {BINARY_CELLS.map((cell, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-center digit-animate"
                  style={{
                    animationDelay: `${cell.delayMs}ms`,
                    animationDuration: `${cell.durationMs}ms`,
                  }}
                >
                  {cell.digit}
                </div>
              ))}
            </div>
            <div className="absolute bottom-2 right-2 flex space-x-1" />
          </div>

          {/* Analytics Bar Chart Card */}
          <div className="absolute right-[23%] top-[50%] -translate-y-1/2 w-[15%] h-28 border border-teal-500/30 bg-gray-900/80 rounded-md shadow-md shadow-teal-900/20 overflow-hidden">
            <div className="absolute inset-0 pt-5 px-2 pb-2">
              <div className="w-full h-full flex flex-col justify-between opacity-40">
                <div className="w-full h-px bg-teal-500/20" />
                <div className="w-full h-px bg-teal-500/20" />
                <div className="w-full h-px bg-teal-500/20" />
                <div className="w-full h-px bg-teal-500/20" />
              </div>
            </div>
            <div className="absolute bottom-2 left-2 right-2 h-16 flex items-end justify-around">
              <div className="h-[30%] w-2 bg-gradient-to-t from-teal-500/90 to-teal-400/40 rounded-sm opacity-0 animate-chart-bar-1" />
              <div className="h-[65%] w-2 bg-gradient-to-t from-teal-500/90 to-teal-400/40 rounded-sm opacity-0 animate-chart-bar-2" />
              <div className="h-[45%] w-2 bg-gradient-to-t from-teal-500/90 to-teal-400/40 rounded-sm opacity-0 animate-chart-bar-3" />
              <div className="h-[80%] w-2 bg-gradient-to-t from-teal-500/90 to-teal-400/40 rounded-sm opacity-0 animate-chart-bar-4" />
              <div className="h-[25%] w-2 bg-gradient-to-t from-teal-500/90 to-teal-400/40 rounded-sm opacity-0 animate-chart-bar-5" />
            </div>
          </div>

          {/* Incoming Geospatial Prompt Flows */}
          <div className="absolute left-[8%] top-[42%] text-xs text-blue-400/80 font-mono animate-text-flow-1">
            map land cover
          </div>
          <div className="absolute left-[6%] top-[45%] text-xs text-blue-400/80 font-mono animate-text-flow-2">
            map forest loss
          </div>
          <div className="absolute left-[10%] top-[48%] text-xs text-blue-400/80 font-mono animate-text-flow-3">
            analyze risk
          </div>
          <div className="absolute left-[7%] top-[54%] text-xs text-blue-400/80 font-mono animate-text-flow-4">
            analyze air pollution
          </div>

          {/* Outgoing Insight Flows */}
          <div className="absolute right-[28%] top-[42%] text-xs text-teal-400/80 font-mono animate-text-flow-out-1">
            43.2% forest cover
          </div>
          <div className="absolute right-[26%] top-[45%] text-xs text-teal-400/80 font-mono animate-text-flow-out-2">
            pollution levels: low
          </div>
          <div className="absolute right-[24%] top-[57%] text-xs text-teal-400/80 font-mono animate-text-flow-out-3">
            risk of flooding: high
          </div>
          <div className="absolute right-[32%] top-[54%] text-xs text-teal-400/80 font-mono animate-text-flow-out-4">
            deforestation: 10%
          </div>
        </div>

        {/* SVG Transfer Pulse & Floating Metrics */}
        <svg
          width="100%"
          height="100%"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute inset-0"
          viewBox="0 0 800 800"
        >
          <defs>
            <linearGradient
              id="pulseGradient"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="0%"
            >
              <stop offset="0%" stopColor="rgba(236, 72, 153, 0.7)" />
              <stop offset="100%" stopColor="rgba(56, 189, 248, 0.7)" />
            </linearGradient>
            <filter id="softBlur" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="1.5" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
            <filter id="edgeGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="1" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
            <linearGradient
              id="processingGradient"
              x1="0%"
              y1="0%"
              x2="0%"
              y2="100%"
            >
              <stop offset="0%" stopColor="rgba(56, 189, 248, 0.9)" />
              <stop offset="50%" stopColor="rgba(16, 185, 129, 0.9)" />
              <stop offset="100%" stopColor="rgba(20, 184, 166, 0.9)" />
            </linearGradient>
          </defs>
          <line
            x1="390"
            y1="400"
            x2="580"
            y2="400"
            stroke="url(#pulseGradient)"
            strokeWidth="2"
            strokeDasharray="190"
            strokeDashoffset="190"
            filter="url(#softBlur)"
            className="data-transfer-pulse"
          />
          <line
            x1="390"
            y1="380"
            x2="390"
            y2="420"
            stroke="rgba(236, 72, 153, 0.8)"
            strokeWidth="2"
            filter="url(#edgeGlow)"
            className="edge-highlight"
          />
          <g className="data-particles">
            <circle
              cx="390"
              cy="400"
              r="3"
              fill="rgba(168, 85, 247, 0.8)"
              className="data-particle particle-2"
            />
            <circle
              cx="390"
              cy="410"
              r="2"
              fill="rgba(56, 189, 248, 0.8)"
              className="data-particle particle-3"
            />
          </g>
          <text
            x="390"
            y="385"
            fill="rgba(236, 72, 153, 0.8)"
            className="data-text text-1"
            style={{ fontSize: "10px", fontFamily: "monospace" }}
          >
            34.2%
          </text>
          <text
            x="390"
            y="400"
            fill="rgba(168, 85, 247, 0.8)"
            className="data-text text-2"
            style={{ fontSize: "10px", fontFamily: "monospace" }}
          >
            5.3 mol/m³
          </text>
          <text
            x="390"
            y="415"
            fill="rgba(56, 189, 248, 0.8)"
            className="data-text text-3"
            style={{ fontSize: "10px", fontFamily: "monospace" }}
          >
            17.6 ppm
          </text>
        </svg>

        {/* Processing Scan Line */}
        <div className="absolute left-[38%] top-1/2 -translate-x-1/2 -translate-y-1/2 w-[25%] h-36 overflow-hidden pointer-events-none z-10">
          <div className="processing-line-container">
            <div className="processing-scan-line" />
          </div>
        </div>
      </div>

      {/* Top-Left Brand Logo */}
      <div className="relative z-20 flex items-center gap-3 text-lg font-medium">
        <Image
          alt="Chat2Geo logo"
          width={64}
          height={51}
          src="/images/logo_chat2geo.svg"
          priority
        />
        <span className="text-xl font-semibold tracking-tight text-white">
          Chat2Geo
        </span>
      </div>

      {/* Bottom-Left Tagline */}
      <div className="relative z-20 mt-auto">
        <div className="max-w-md">
          <blockquote className="text-lg font-light leading-relaxed">
            <p>Risk and conservation insights, just a prompt away</p>
          </blockquote>
        </div>
      </div>
    </div>
  );
}
