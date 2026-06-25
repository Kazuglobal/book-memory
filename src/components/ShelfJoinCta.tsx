"use client";

import type { ReactNode } from "react";

type ShelfEngagementPayload = {
  eventType: "join_cta_click" | "interview_started";
  shareUuid?: string;
  joinToken?: string;
  location?: string;
  source?: string | null;
};

export function trackShelfEngagement(payload: ShelfEngagementPayload) {
  const body = JSON.stringify(payload);

  if (typeof navigator !== "undefined" && navigator.sendBeacon) {
    const sent = navigator.sendBeacon(
      "/api/shelves/engagement",
      new Blob([body], { type: "application/json" })
    );
    if (sent) return;
  }

  fetch("/api/shelves/engagement", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {
    // Engagement confirmation should never block navigation or form completion.
  });
}

export default function ShelfJoinCta({
  href,
  className,
  shareUuid,
  location,
  children,
}: {
  href: string;
  className: string;
  shareUuid: string;
  location: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      className={className}
      data-engagement-event="shelf_join_cta_click"
      data-engagement-location={location}
      onClick={() =>
        trackShelfEngagement({
          eventType: "join_cta_click",
          shareUuid,
          location,
        })
      }
    >
      {children}
    </a>
  );
}
