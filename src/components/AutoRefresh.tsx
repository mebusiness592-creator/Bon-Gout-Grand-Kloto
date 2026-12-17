"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const active = document.activeElement;
      const editing = active instanceof HTMLElement && (
        active.matches("input, textarea, select, [contenteditable='true']") ||
        Boolean(active.closest("form, [role='dialog'], .modal"))
      );
      if (editing || document.querySelector(".modal, [data-uploading='true']")) return;
      router.refresh();
    }, 7000);
    return () => window.clearInterval(timer);
  }, [router]);
  return null;
}
