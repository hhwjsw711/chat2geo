import React from "react";

export default function IntegrationsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <main className="min-w-0 grow">{children}</main>;
}
