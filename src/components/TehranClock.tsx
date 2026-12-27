"use client";

import React, { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { getTehranTimeString } from "@/lib/jalali";

export function TehranClock({
  withSeconds = true,
  className = "",
}: {
  withSeconds?: boolean;
  className?: string;
}) {
  const [timeStr, setTimeStr] = useState("");

  useEffect(() => {
    const update = () => setTimeStr(getTehranTimeString(new Date(), withSeconds));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [withSeconds]);

  if (!timeStr) return null;

  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span dir="ltr">{timeStr}</span>
      <span>(تهران)</span>
    </span>
  );
}
