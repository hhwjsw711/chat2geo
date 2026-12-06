"use client";

import { useEffect, useRef } from "react";
import { driver, type DriveStep, type Driver } from "driver.js";
import "driver.js/dist/driver.css";
import { useWorkspaceStore } from "@/stores/use-workspace-store";

const TOUR_STEPS: DriveStep[] = [
  {
    element: "#tour-chat-input-editor",
    popover: {
      title: "提出任意地理空间问题",
      description:
        "描述目标位置、时间范围或风险事件。输入「@」可引用已保存的研究区（ROI）或上传文件，输入「/」可调用快捷指令（如 /compose_insights）。",
      side: "top",
      align: "center",
    },
  },
  {
    element: "#tour-chat-add-resources",
    popover: {
      title: "关联研究区（ROI）、文件与项目资产",
      description:
        "从本地上传 GeoJSON、CSV 或 GeoTIFF 图层，在地图上绘制自定义研究区（ROI），或直接从资产库选用可复用资源。",
      side: "top",
      align: "start",
    },
  },
  {
    element: "#tour-chat-agent-mode",
    popover: {
      title: "选择智能体模式与会话控制",
      description:
        "在快速 Core 模式与深度多步 Super 模式之间自由切换，查看当前会话资产，或在下方调整公制/英制单位与外部数据集成。",
      side: "top",
      align: "start",
    },
  },
  {
    element: "#tour-open-insights-viewer, [data-tour='insights-panel']",
    popover: {
      title: "查看实时地图、三维地形与分析报告",
      description:
        "打开洞察视图浏览卫星影像叠加图层，倾斜视角探索交互式三维地形，绘制研究区（ROI）、查看属性表、量算距离或分享报告。",
      side: "left",
      align: "center",
    },
  },
];

export default function GuidedTourOverlay() {
  const tourOpen = useWorkspaceStore((s) => s.tourOpen);
  const tourStep = useWorkspaceStore((s) => s.tourStep);
  const setTourStep = useWorkspaceStore((s) => s.setTourStep);
  const closeTour = useWorkspaceStore((s) => s.closeTour);

  const driverRef = useRef<Driver | null>(null);

  useEffect(() => {
    if (!tourOpen) {
      if (driverRef.current?.isActive()) {
        driverRef.current.destroy();
      }
      driverRef.current = null;
      return;
    }

    const activeSteps: DriveStep[] = TOUR_STEPS.map((step) => {
      const selector = typeof step.element === "string" ? step.element : undefined;
      const found = selector ? document.querySelector(selector) : null;
      return found ? step : { popover: step.popover };
    });

    const instance = driver({
      showProgress: true,
      progressText: "{{current}} / {{total}}",
      animate: true,
      allowClose: true,
      overlayOpacity: 0.45,
      stagePadding: 8,
      stageRadius: 12,
      nextBtnText: "下一步",
      prevBtnText: "上一步",
      doneBtnText: "完成",
      closeBtnLabel: "关闭",
      steps: activeSteps,
      onHighlighted: (_el, _step, opts) => {
        const idx = opts.state.activeIndex;
        if (typeof idx === "number") {
          setTourStep(idx);
        }
      },
      onDestroyed: () => {
        driverRef.current = null;
        closeTour();
      },
    });

    driverRef.current = instance;
    instance.drive(Math.min(tourStep, activeSteps.length - 1));

    return () => {
      if (instance.isActive()) {
        instance.destroy();
      }
      driverRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourOpen]);

  return null;
}
