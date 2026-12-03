import React from "react";

export default function ChatHistoryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <main className="min-w-0 grow">{children}</main>;
}
