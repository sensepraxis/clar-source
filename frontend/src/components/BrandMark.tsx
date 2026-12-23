/**
 * 品牌标识 —— 纯 SVG，跟随当前色板。
 *
 * 图形含义：一条水波（养殖水体）+ 一枚水滴（检测取样的水滴），
 * 中心的高亮圆点代表「一滴水里的残留被看见」—— 正是本产品的核心动作。
 */
export function BrandMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="bm-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0e9fae" />
          <stop offset="100%" stopColor="#7c5cf0" />
        </linearGradient>
      </defs>
      {/* 水波 */}
      <path
        d="M3.5 22.5c3.6 3.6 7.1 4.4 12.5 4.4s8.9-.8 12.5-4.4"
        fill="none"
        stroke="url(#bm-grad)"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.8"
      />
      {/* 水滴轮廓 */}
      <path
        d="M16 3.6c-4.4 0-7.9 3.7-7.9 8.2 0 3.3 1.7 5.6 3.6 7.1v3.3h8.6v-3.3c1.9-1.5 3.6-3.8 3.6-7.1 0-4.5-3.5-8.2-7.9-8.2z"
        fill="none"
        stroke="url(#bm-grad)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {/* 中心高亮点 —— 被检出的残留 */}
      <circle cx="16" cy="11.4" r="2.3" fill="url(#bm-grad)" />
    </svg>
  );
}
