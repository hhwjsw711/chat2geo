"use client";

import React from "react";
import { Streamdown } from "streamdown";

export default function StreamdownMarkdown({
  content,
  streaming = false,
  className = "",
}: {
  content: string;
  streaming?: boolean;
  className?: string;
}) {
  if (!content) return null;
  return (
    <div
      className={`streamdown-prose text-sm leading-relaxed text-foreground ${className}`}
    >
      <Streamdown
        mode={streaming ? "streaming" : "static"}
        isAnimating={streaming}
        shikiTheme={["github-light", "github-dark"]}
      >
        {content}
      </Streamdown>
    </div>
  );
}
