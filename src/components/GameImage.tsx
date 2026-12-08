"use client";

import { useState } from "react";
import { imageUrl } from "@/lib/images";

type Props = { path?: string; alt: string; size: number; label: string; color?: string; round?: boolean };

/** Game icon with an initial-letter placeholder when the path is missing or the image fails to load. */
export default function GameImage({ path, alt, size, label, color = "#3a3b44", round = false }: Props) {
  const [failed, setFailed] = useState(false);
  const src = imageUrl(path);
  const shape = round ? "rounded-full" : "rounded-xl";
  if (!src || failed) {
    return (
      <span aria-hidden className={`grid shrink-0 place-items-center font-bold text-accent-ink ${shape}`}
        style={{ width: size, height: size, background: color, fontSize: size * 0.4 }}>
        {label.slice(0, 1)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- configurable external host; Next image optimisation not wanted for third-party art
    <img src={src} alt={alt} width={size} height={size} loading="lazy" onError={() => setFailed(true)}
      className={`shrink-0 bg-raised object-cover ${shape}`} style={{ width: size, height: size }} />
  );
}
