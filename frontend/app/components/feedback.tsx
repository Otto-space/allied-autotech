"use client";
import { useEffect } from "react";
import { notify, type NoticeTone } from "@/lib/notifications";
import { useScrollToMessage } from "@/lib/use-scroll-to-message";

export function Feedback({
  message,
  title,
  tone = "error",
  toast,
  scrollToMessage = Boolean(toast),
}: {
  message?: string | null;
  title?: string;
  tone?: NoticeTone;
  toast?: string;
  scrollToMessage?: boolean;
}) {
  // Passive load failures announce inline without moving the reader's viewport.
  // Action feedback opts in with a toast or an explicit scrollToMessage flag.
  const ref = useScrollToMessage(scrollToMessage ? message : undefined);
  useEffect(() => {
    if (message && toast) notify(toast, { tone, inlineAnnounced: true });
  }, [message, toast, tone]);
  if (!message) return null;
  return (
    <div
      className={`notice ${tone === "info" ? "" : tone}`}
      ref={ref}
      role={tone === "error" ? "alert" : "status"}
      aria-atomic="true"
    >
      {title && <strong className="notice-title">{title}</strong>}
      {message}
    </div>
  );
}
