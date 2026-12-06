"use client";

import React, { useEffect, useState } from "react";
import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useWorkspaceStore } from "@/stores/use-workspace-store";

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const startTour = useWorkspaceStore((s) => s.startTour);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const runAction = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[15000] flex items-start justify-center bg-black/45 pt-[15vh] backdrop-blur-[1px]"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <Command label="命令菜单" className="flex flex-col">
          <div className="flex items-center border-b border-border px-3">
            <Command.Input
              autoFocus
              placeholder="快速跳转工作区、工具或设置..."
              className="h-11 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              ESC
            </kbd>
          </div>
          <Command.List className="max-h-72 overflow-y-auto p-2 text-sm">
            <Command.Empty className="py-6 text-center text-xs text-muted-foreground">
              没有匹配的命令。
            </Command.Empty>

            <Command.Group
              heading="页面导航"
              className="px-2 py-1 text-[11px] font-medium text-muted-foreground"
            >
              <Command.Item
                onSelect={() => runAction(() => router.push("/"))}
                className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-foreground aria-selected:bg-hover"
              >
                <span>新对话</span>
                <span className="text-xs text-muted-foreground">/</span>
              </Command.Item>
              <Command.Item
                onSelect={() => runAction(() => router.push("/studio"))}
                className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-foreground aria-selected:bg-hover"
              >
                <span>Chat2Geo 空间工作室</span>
                <span className="text-xs text-muted-foreground">/studio</span>
              </Command.Item>
              <Command.Item
                onSelect={() => runAction(() => router.push("/projects"))}
                className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-foreground aria-selected:bg-hover"
              >
                <span>项目</span>
                <span className="text-xs text-muted-foreground">/projects</span>
              </Command.Item>
              <Command.Item
                onSelect={() => runAction(() => router.push("/knowledge-base"))}
                className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-foreground aria-selected:bg-hover"
              >
                <span>知识库</span>
                <span className="text-xs text-muted-foreground">/knowledge-base</span>
              </Command.Item>
              <Command.Item
                onSelect={() => runAction(() => router.push("/tasks"))}
                className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-foreground aria-selected:bg-hover"
              >
                <span>定时任务</span>
                <span className="text-xs text-muted-foreground">/tasks</span>
              </Command.Item>
              <Command.Item
                onSelect={() => runAction(() => router.push("/integrations"))}
                className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-foreground aria-selected:bg-hover"
              >
                <span>外部数据集成（Google Drive、OneDrive、ArcGIS Online）</span>
                <span className="text-xs text-muted-foreground">/integrations</span>
              </Command.Item>
              <Command.Item
                onSelect={() => runAction(() => router.push("/api-keys"))}
                className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-foreground aria-selected:bg-hover"
              >
                <span>API 密钥与 v1 接口文档</span>
                <span className="text-xs text-muted-foreground">/api-keys</span>
              </Command.Item>
            </Command.Group>

            <Command.Group
              heading="工作区操作"
              className="mt-1 px-2 py-1 text-[11px] font-medium text-muted-foreground"
            >
              <Command.Item
                onSelect={() =>
                  runAction(() =>
                    setTheme(resolvedTheme === "dark" ? "light" : "dark")
                  )
                }
                className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-foreground aria-selected:bg-hover"
              >
                <span>切换浅色 / 深色主题</span>
                <span className="text-xs text-muted-foreground">
                  {resolvedTheme === "dark" ? "切换至浅色" : "切换至深色"}
                </span>
              </Command.Item>
              <Command.Item
                onSelect={() => runAction(() => startTour())}
                className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-foreground aria-selected:bg-hover"
              >
                <span>启动交互式功能导览</span>
                <span className="text-xs text-muted-foreground">功能引导</span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
