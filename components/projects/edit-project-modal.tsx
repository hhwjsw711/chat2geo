"use client";

import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ChevronDownIcon } from "@/components/icons/georetina-icons";
import {
  PROJECT_ICON_OPTIONS,
  ProjectIcon,
} from "@/components/projects/project-icon";
import { useWorkspaceStore } from "@/stores/use-workspace-store";
import useToastMessageStore from "@/stores/use-toast-message-store";

const PROJECT_ICON_LABELS_ZH: Record<string, string> = {
  folder: "文件夹",
  globe: "全球",
  trees: "林业",
  leaf: "生态保护",
  droplets: "水文",
  flame: "林火",
  building: "城市",
  mountain: "地形",
  map: "制图",
  satellite: "遥感",
  layers: "GIS 图层",
  shield: "气候风险",
};

export default function EditProjectModal() {
  const editingProjectId = useWorkspaceStore((s) => s.editingProjectId);
  const setEditingProjectId = useWorkspaceStore((s) => s.setEditingProjectId);
  const projects = useWorkspaceStore((s) => s.projects);
  const updateProject = useWorkspaceStore((s) => s.updateProject);

  const project = projects.find((p) => p.id === editingProjectId) ?? null;

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("folder");
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (project) {
      setName(project.name);
      setDescription(project.description);
      setIcon(project.icon || "folder");
      setSaving(false);
    }
  }, [project]);

  const isDirty =
    project != null &&
    (name.trim() !== project.name ||
      description !== project.description ||
      icon !== (project.icon || "folder")) &&
    name.trim().length > 0;

  const selectedIconOption =
    PROJECT_ICON_OPTIONS.find((opt) => opt.id === icon) ??
    PROJECT_ICON_OPTIONS[0];
  const selectedIconLabel =
    PROJECT_ICON_LABELS_ZH[selectedIconOption.id] ?? selectedIconOption.label;

  const handleSave = async () => {
    if (!project || !isDirty || saving) return;
    setSaving(true);
    try {
      const ok = await updateProject(project.id, {
        name: name.trim(),
        description,
        icon,
      });
      if (!ok) {
        useToastMessageStore
          .getState()
          .setToastMessage("保存项目修改失败，请重试。", "error");
        return;
      }
      setEditingProjectId(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={Boolean(project)}
      onOpenChange={(open) => {
        if (!open && !saving) setEditingProjectId(null);
      }}
    >
      <DialogContent className="max-w-md z-[12001] bg-background">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold leading-none tracking-tight">
            编辑项目
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            更新项目的图标、名称与简介。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <label
              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
              htmlFor="project-form-name"
            >
              名称
            </label>
            <input
              id="project-form-name"
              maxLength={120}
              placeholder="项目名称"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-input-background px-3 py-2 text-base text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
            />
          </div>

          <div
            role="group"
            aria-labelledby="project-form-icon-label"
            className="space-y-2"
          >
            <label
              id="project-form-icon-label"
              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
            >
              图标
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Popover open={iconPickerOpen} onOpenChange={setIconPickerOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-describedby="project-form-icon-hint"
                    className="inline-flex items-center justify-center whitespace-nowrap rounded-sm text-sm transition-colors focus:outline-none focus-visible:outline-none border border-input bg-transparent hover:bg-hover hover:text-accent-foreground h-10 py-2 cursor-pointer gap-2.5 px-3 font-normal"
                  >
                    <ProjectIcon
                      iconId={icon}
                      size={18}
                      strokeWidth={1.5}
                      className="shrink-0 text-foreground"
                    />
                    <span>{selectedIconLabel}</span>
                    <ChevronDownIcon
                      size={16}
                      strokeWidth={1.5}
                      className="text-muted-foreground"
                    />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="z-[13000] w-64 p-2 bg-popover"
                >
                  <div className="grid grid-cols-4 gap-1.5">
                    {PROJECT_ICON_OPTIONS.map((opt) => {
                      const IconComp = opt.Icon;
                      const active = icon === opt.id;
                      const iconLabel =
                        PROJECT_ICON_LABELS_ZH[opt.id] ?? opt.label;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          title={iconLabel}
                          onClick={() => {
                            setIcon(opt.id);
                            setIconPickerOpen(false);
                          }}
                          className={`flex flex-col items-center justify-center gap-1 rounded-md p-2 text-[11px] cursor-pointer transition-colors ${
                            active
                              ? "bg-primary/15 text-foreground ring-1 ring-primary"
                              : "text-muted-foreground hover:bg-muted hover:text-foreground"
                          }`}
                        >
                          <IconComp size={18} strokeWidth={1.5} />
                          <span className="truncate w-full text-center">
                            {iconLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <p
              id="project-form-icon-hint"
              className="text-xs text-muted-foreground"
            >
              将替代默认文件夹图标显示在项目名称旁。
            </p>
          </div>

          <div className="space-y-2">
            <label
              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
              htmlFor="project-form-description"
            >
              简介
            </label>
            <textarea
              id="project-form-description"
              rows={4}
              maxLength={500}
              placeholder="可选的项目简介"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
            />
            <p className="text-xs text-muted-foreground">
              {description.length}/500
            </p>
          </div>
        </div>

        <DialogFooter className="flex flex-col-reverse sm:flex-row sm:space-x-2 sm:justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => setEditingProjectId(null)}
            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none disabled:pointer-events-none disabled:opacity-40 border border-input bg-transparent hover:bg-hover hover:text-accent-foreground h-10 px-4 py-2"
          >
            取消
          </button>
          <button
            type="button"
            disabled={!isDirty || saving}
            onClick={handleSave}
            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none disabled:pointer-events-none disabled:opacity-30 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2"
          >
            {saving ? "保存中..." : "保存更改"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
