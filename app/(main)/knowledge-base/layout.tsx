import React from "react";

export default function KnowledgeBaseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <main className="grow min-w-0">{children}</main>;
}
