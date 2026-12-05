"use client";
import { useEffect } from "react";
import { toast } from "sonner";
import useToastMessageStore from "@/stores/use-toast-message-store";
import { useTheme } from "next-themes";
import {
  IconCircleCheckFilled,
  IconCircleXFilled,
  IconAlertCircleFilled,
  IconInfoCircleFilled,
  IconX,
} from "@tabler/icons-react";

export default function ToastMessage() {
  const { toastMessage, toastType, toastId, setToastMessage } =
    useToastMessageStore();
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (!toastId || !toastMessage) return;

    const isDark = resolvedTheme === "dark";
    const darkBgText = "bg-muted text-foreground";
    const lightBgText = "bg-[#fffdf7] text-gray-700";

    const toastStyles = {
      success: {
        background: isDark ? darkBgText : lightBgText,
        ring: "ring-green-600/15",
        shadowColor: "shadow-green-600/10",
        icon: <IconCircleCheckFilled size={20} className="text-green-600" />,
      },
      error: {
        background: isDark ? darkBgText : lightBgText,
        ring: "ring-red-600/20",
        shadowColor: "shadow-red-600/10",
        icon: <IconCircleXFilled size={20} className="text-red-600" />,
      },
      warning: {
        background: isDark ? darkBgText : lightBgText,
        ring: "ring-amber-500/20",
        shadowColor: "shadow-amber-500/10",
        icon: <IconAlertCircleFilled size={20} className="text-amber-500" />,
      },
      default: {
        background: isDark ? darkBgText : lightBgText,
        ring: "ring-blue-600/15",
        shadowColor: "shadow-blue-600/10",
        icon: <IconInfoCircleFilled size={20} className="text-blue-600" />,
      },
    };

    const selectedStyle = toastStyles[toastType || "default"];

    const toastIdVal = toast.custom(
      (id) => (
        <div
          data-toast-id={String(id)}
          className={`
            ${selectedStyle.background}
            ${selectedStyle.ring}
            ${selectedStyle.shadowColor}
            shadow-lg ring-1 rounded-xl w-[380px] max-w-[92vw]
            border border-stone-300 dark:border-stone-600
            transition-all duration-300 ease-in-out pointer-events-auto
            relative z-[20000]
          `}
        >
          <div className="flex gap-3 py-4 px-4 pr-10">
            <div className="shrink-0 mt-0.5">{selectedStyle.icon}</div>
            <div className="flex-1 min-w-0">
              <div className="text-sm leading-relaxed font-medium break-words whitespace-pre-wrap line-clamp-4">
                {toastMessage}
              </div>
            </div>
            <button
              type="button"
              onClick={() => toast.dismiss(id)}
              className="shrink-0 p-1.5 rounded-lg text-gray-400/80 hover:text-foreground hover:bg-foreground/5 transition-all absolute top-2.5 right-2.5 cursor-pointer"
              aria-label="Close"
            >
              <IconX size={16} />
            </button>
          </div>
        </div>
      ),
      {
        duration: toastType === "error" ? 8000 : 5000,
        position: "bottom-right",
      }
    );

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        toast.dismiss(toastIdVal);
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [toastId, toastMessage, toastType, resolvedTheme, setToastMessage]);

  return null;
}
