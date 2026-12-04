import React, { useEffect, useMemo, useState } from 'react';

interface SnowfallProps {
  count?: number;
}

interface FlakeSpec {
  id: number;
  leftPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  swayPx: number;
  opacity: number;
}

/**
 * Hiệu ứng tuyết rơi thuần CSS (chỉ animate transform để mượt 60fps).
 * Giảm còn 25 hạt trên mobile, tự tắt khi prefers-reduced-motion bật.
 */
export const Snowfall: React.FC<SnowfallProps> = ({ count = 60 }) => {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768;
  });

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const effectiveCount = isMobile ? Math.min(25, count) : count;

  const flakes = useMemo<FlakeSpec[]>(() => {
    const list: FlakeSpec[] = [];
    for (let i = 0; i < effectiveCount; i++) {
      // Sinh giả ngẫu nhiên ổn định theo index để không nhảy khi re-render
      const seed1 = ((i * 73 + 19) % 100) / 100;
      const seed2 = ((i * 41 + 7) % 100) / 100;
      const seed3 = ((i * 97 + 31) % 100) / 100;
      const seed4 = ((i * 53 + 13) % 100) / 100;

      list.push({
        id: i,
        leftPct: seed1 * 100,
        sizePx: 4 + Math.round(seed2 * 4), // 4–8px
        durationSec: 9 + seed3 * 10, // 9–19s
        delaySec: -(seed4 * 19),
        swayPx: (i % 2 === 0 ? 1 : -1) * (10 + Math.round(seed2 * 14)),
        opacity: 0.55 + seed4 * 0.4,
      });
    }
    return list;
  }, [effectiveCount]);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-40 overflow-hidden"
    >
      {flakes.map((f) => (
        <span
          key={f.id}
          className="xmas-snowflake"
          style={
            {
              left: `${f.leftPct}%`,
              width: `${f.sizePx}px`,
              height: `${f.sizePx}px`,
              opacity: f.opacity,
              animationDuration: `${f.durationSec}s`,
              animationDelay: `${f.delaySec}s`,
              '--xmas-sway': `${f.swayPx}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};

export default Snowfall;
