import React from 'react';

const BULB_COLORS = ['#C62839', '#E0A82E', '#22C55E', '#38BDF8', '#F2CC6B', '#EF4444'];

/** Dây đèn nhiều màu treo dưới mép Header */
export const ChristmasHeaderLights: React.FC = () => (
  <div
    aria-hidden="true"
    className="w-full overflow-hidden pointer-events-none h-4 -mb-1 select-none"
  >
    <svg
      viewBox="0 0 1200 22"
      preserveAspectRatio="none"
      className="w-full h-full"
      fill="none"
    >
      <path
        d="M0 3 Q30 10 60 3 T120 3 T180 3 T240 3 T300 3 T360 3 T420 3 T480 3 T540 3 T600 3 T660 3 T720 3 T780 3 T840 3 T900 3 T960 3 T1020 3 T1080 3 T1140 3 T1200 3"
        stroke="#0F3D2B"
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />
      {Array.from({ length: 30 }).map((_, idx) => {
        const cx = 20 + idx * 40;
        const color = BULB_COLORS[idx % BULB_COLORS.length];
        return (
          <g key={idx} className="xmas-bulb">
            <rect x={cx - 2} y={4} width={4} height={3} rx={1} fill="#0F3D2B" />
            <ellipse cx={cx} cy={12} rx={4} ry={5.5} fill={color} />
            <ellipse cx={cx - 1} cy={10} rx={1.2} ry={2} fill="#FFFFFF" fillOpacity="0.45" />
          </g>
        );
      })}
    </svg>
  </div>
);

/** Cây thông, hộp quà và nền tuyết ở đáy Sidebar */
export const ChristmasSidebarScene: React.FC = () => (
  <div
    aria-hidden="true"
    className="relative w-full pt-4 mt-auto pointer-events-none select-none overflow-hidden"
  >
    <svg
      viewBox="0 0 260 96"
      className="w-full h-24 block"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Tuyết phủ đáy */}
      <path
        d="M0 78 Q45 64 95 76 T195 72 T260 76 L260 96 L0 96 Z"
        fill="#F0F5F2"
        fillOpacity="0.95"
      />
      <path
        d="M0 84 Q70 74 140 84 T260 80 L260 96 L0 96 Z"
        fill="#FFFFFF"
      />

      {/* Cây thông bên trái */}
      <rect x="44" y="68" width="8" height="12" rx="1.5" fill="#7C4A2D" />
      <polygon points="48,14 24,44 72,44" fill="#14533A" />
      <polygon points="48,28 20,56 76,56" fill="#196A4B" />
      <polygon points="48,42 16,70 80,70" fill="#1D7A56" />
      {/* Ngôi sao vàng đỉnh cây */}
      <polygon
        points="48,6 50.5,11.5 56.5,12 52,16 53.3,22 48,18.8 42.7,22 44,16 39.5,12 45.5,11.5"
        fill="#F2CC6B"
      />
      {/* Quả châu trang trí */}
      <circle cx="42" cy="40" r="2.5" fill="#C62839" />
      <circle cx="56" cy="50" r="2.5" fill="#E0A82E" />
      <circle cx="36" cy="61" r="2.5" fill="#F2CC6B" />
      <circle cx="58" cy="63" r="2.5" fill="#C62839" />

      {/* Hộp quà 1 (đỏ thắt nơ vàng) */}
      <rect x="92" y="62" width="22" height="18" rx="2.5" fill="#C62839" />
      <rect x="101" y="62" width="4" height="18" fill="#F2CC6B" />
      <rect x="92" y="69" width="22" height="3.5" fill="#F2CC6B" />
      <path d="M103 62 C98 57 95 60 101 62 M103 62 C108 57 111 60 105 62" stroke="#F2CC6B" strokeWidth="1.5" />

      {/* Hộp quà 2 (vàng thắt nơ đỏ) */}
      <rect x="120" y="67" width="17" height="14" rx="2" fill="#E0A82E" />
      <rect x="127" y="67" width="3" height="14" fill="#A81F30" />
      <rect x="120" y="72.5" width="17" height="2.8" fill="#A81F30" />

      {/* Hạt tuyết nhỏ trang trí */}
      <circle cx="172" cy="36" r="2" fill="#FFFFFF" fillOpacity="0.45" />
      <circle cx="204" cy="24" r="1.5" fill="#F2CC6B" fillOpacity="0.55" />
      <circle cx="228" cy="48" r="2.2" fill="#FFFFFF" fillOpacity="0.4" />
    </svg>
  </div>
);

/** Hạt tuyết mờ trang trí bên trong Banner đỏ */
export const ChristmasBannerSnow: React.FC = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 600 110"
    preserveAspectRatio="none"
    className="absolute inset-0 w-full h-full pointer-events-none select-none opacity-30"
    fill="none"
  >
    <circle cx="48" cy="24" r="3" fill="#FFFFFF" />
    <circle cx="120" cy="74" r="2" fill="#F2CC6B" />
    <circle cx="210" cy="28" r="2.5" fill="#FFFFFF" />
    <circle cx="315" cy="82" r="3.5" fill="#FFFFFF" />
    <circle cx="410" cy="22" r="2" fill="#F2CC6B" />
    <circle cx="495" cy="66" r="3" fill="#FFFFFF" />
    <circle cx="560" cy="30" r="2.5" fill="#FFFFFF" />
    <path d="M535 76 L547 76 M541 70 L541 82 M537 72 L545 80 M545 72 L537 80" stroke="#F2CC6B" strokeWidth="1.3" strokeLinecap="round" />
    <path d="M82 40 L92 40 M87 35 L87 45 M83.5 36.5 L90.5 43.5 M90.5 36.5 L83.5 43.5" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
);

/** Nón ông già Noel nhỏ gắn góc avatar */
export const ChristmasSantaHat: React.FC = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 36 32"
    className="w-7 h-7 -rotate-12 pointer-events-none select-none drop-shadow-xs"
    fill="none"
  >
    <path d="M6 21 C10 8 22 4 29 12 C25 14 23 18 24 21 Z" fill="#C62839" />
    <path d="M29 12 C31 14 31 16 29 17" stroke="#A81F30" strokeWidth="1.5" strokeLinecap="round" />
    <circle cx="30" cy="14.5" r="3.4" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="0.8" />
    <rect x="4" y="19" width="22" height="5.5" rx="2.75" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="0.8" />
  </svg>
);

/** Icon bông tuyết SVG cho tiêu đề mỗi nhóm thông tin */
export const ChristmasSnowflakeIcon: React.FC<{ className?: string }> = ({
  className = 'w-3.5 h-3.5',
}) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <line x1="12" y1="2" x2="12" y2="22" />
    <line x1="2" y1="12" x2="22" y2="12" />
    <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
    <line x1="19.07" y1="4.93" x2="4.93" y2="19.07" />
    <polyline points="9 5 12 8 15 5" />
    <polyline points="9 19 12 16 15 19" />
    <polyline points="5 9 8 12 5 15" />
    <polyline points="19 9 16 12 19 15" />
  </svg>
);
