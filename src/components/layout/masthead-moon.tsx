"use client";

import { useState } from "react";

export function MastheadMoon() {
  const [playing, setPlaying] = useState(false);
  function play() {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(true);
  }

  return (
    <button
      type="button"
      aria-label="播放月相变化"
      className="masthead-disc"
      data-playing={playing || undefined}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") play();
      }}
      onClick={play}
      onAnimationEnd={() => setPlaying(false)}
    />
  );
}
