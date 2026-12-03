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
import { ChevronDownIcon, FolderIcon } from "@/components/icons/georetina-icons";
import { useWorkspaceStore } from "@/stores/use-workspace-store";

export default function EditProjectModal() {
  const editingProjectId = useWorkspaceStore((s) => s.editingProjectId);
  const setEditingProjectId = useWorkspaceStore((s) => s.setEditingProjectId);
  const projects = useWorkspaceStore((s) => s.projects);
  const updateProject = useWorkspaceStore((s) => s.updateProject);

  const project = projects.find((p) => p.id === editingProjectId) ?? null;

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (project) {
      setName(project.name);
      setDescription(project.description);
    }
  }, [project]);

  const isDirty =
    project != null &&
    (name.trim() !== project.name || description !== project.description) &&
    name.trim().length > 0;

  const handleSave = () => {
    if (!project || !isDirty) return;
    updateProject(project.id, {
      name: name.trim(),
      description,
    });
    setEditingProjectId(null);
  };

  return (
    <Dialog
      open={Boolean(project)}
      onOpenChange={(open) => {
        if (!open) setEditingProjectId(null);
      }}
    >
      <DialogContent className="max-w-md z-[12001] bg-background">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold leading-none tracking-tight">
            Edit project
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Update the project&apos;s icon, name and description.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <label
              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
              htmlFor="project-form-name"
            >
              Name
            </label>
            <input
              id="project-form-name"
              maxLength={120}
              placeholder="Project name"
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
              Icon
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-describedby="project-form-icon-hint"
                className="inline-flex items-center justify-center whitespace-nowrap rounded-sm text-sm transition-colors focus:outline-none focus-visible:outline-none border border-input bg-transparent hover:bg-hover hover:text-accent-foreground h-10 py-2 cursor-pointer gap-2.5 px-3 font-normal"
              >
                <FolderIcon
                  size={20}
                  strokeWidth={1.5}
                  className="shrink-0 text-muted-foreground"
                />
                <span>Choose an icon</span>
                <ChevronDownIcon
                  size={16}
                  strokeWidth={1.5}
                  className="text-muted-foreground"
                />
              </button>
            </div>
            <p
              id="project-form-icon-hint"
              className="text-xs text-muted-foreground"
            >
              Shown beside the project&apos;s name instead of the folder icon.
            </p>
          </div>

          <div className="space-y-2">
            <label
              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
              htmlFor="project-form-description"
            >
              Description
            </label>
            <textarea
              id="project-form-description"
              rows={4}
              maxLength={500}
              placeholder="Optional description"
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
            onClick={() => setEditingProjectId(null)}
            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none border border-input bg-transparent hover:bg-hover hover:text-accent-foreground h-10 px-4 py-2"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!isDirty}
            onClick={handleSave}
            className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none disabled:pointer-events-none disabled:opacity-30 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2"
          >
            Save changes
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
