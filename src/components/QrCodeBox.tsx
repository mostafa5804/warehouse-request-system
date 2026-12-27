"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";

interface QrCodeBoxProps {
  path: string;
  baseUrl?: string | null;
  size?: number;
  label?: string;
}

export function QrCodeBox({
  path,
  baseUrl,
  size = 64,
  label = "اسکن پیگیری",
}: QrCodeBoxProps) {
  const [dataUrl, setDataUrl] = useState<string>("");

  useEffect(() => {
    const origin =
      baseUrl && baseUrl.trim()
        ? baseUrl.trim().replace(/\/+$/, "")
        : typeof window !== "undefined"
        ? window.location.origin
        : "";
    const fullUrl = `${origin}${path}`;
    QRCode.toDataURL(fullUrl, {
      width: size * 2,
      margin: 1,
      color: { dark: "#000000", light: "#ffffff" },
    })
      .then(setDataUrl)
      .catch(() => {});
  }, [path, baseUrl, size]);

  if (!dataUrl) return null;

  return (
    <div className="flex flex-col items-center justify-center">
      <img
        src={dataUrl}
        alt="QR Code"
        style={{ width: `${size}px`, height: `${size}px` }}
        className="border border-black p-0.5 bg-white"
      />
      <span className="text-[9px] font-bold mt-0.5">{label}</span>
    </div>
  );
}
