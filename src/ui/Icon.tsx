// Inline SVG icons drawn for this project (no icon font, no product images).
import type { ReactNode } from "react";

import type { Category } from "../api/types";

export type IconName =
  | "check"
  | "alert"
  | "error"
  | "close"
  | "search"
  | "plus"
  | "minus"
  | "external"
  | "copy"
  | "sun"
  | "moon"
  | "user"
  | "chevron"
  | "trash"
  | "swap"
  | "refresh"
  | "link"
  | "info"
  | "settings"
  | "offline"
  | "box";

const PATHS: Record<IconName, ReactNode> = {
  check: <path d="M3.5 8.5l3 3 6-7" />,
  alert: (
    <>
      <path d="M8 2.2l6.3 11.1H1.7L8 2.2z" />
      <path d="M8 6.6v3.2M8 11.6v.2" />
    </>
  ),
  error: (
    <>
      <circle cx="8" cy="8" r="6.2" />
      <path d="M5.7 5.7l4.6 4.6M10.3 5.7l-4.6 4.6" />
    </>
  ),
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  search: (
    <>
      <circle cx="7" cy="7" r="4.4" />
      <path d="M10.4 10.4l3.2 3.2" />
    </>
  ),
  plus: <path d="M8 3.5v9M3.5 8h9" />,
  minus: <path d="M3.5 8h9" />,
  external: <path d="M6.5 3.5h-3v9h9v-3M9.5 3h3.5v3.500M13 3L7.5 8.500" />,
  copy: (
    <>
      <rect x="5.500" y="5.500" width="8" height="8" rx="1" />
      <path d="M10.5 5.500v-3h-8v8h3" />
    </>
  ),
  sun: (
    <>
      <circle cx="8" cy="8" r="2.800" />
      <path d="M8 1.500v1.700M8 12.800v1.700M1.500 8h1.700M12.800 8h1.700M3.400 3.400l1.200 1.200M11.400 11.400l1.200 1.200M3.400 12.600l1.200-1.200M11.400 4.600l1.200-1.200" />
    </>
  ),
  moon: <path d="M13.200 9.600A5.600 5.600 0 016.400 2.800a5.600 5.600 0 106.800 6.800z" />,
  user: (
    <>
      <circle cx="8" cy="5.500" r="2.700" />
      <path d="M2.800 13.500c.6-2.500 2.700-3.800 5.200-3.800s4.600 1.300 5.200 3.800" />
    </>
  ),
  chevron: <path d="M4 6l4 4 4-4" />,
  trash: <path d="M2.500 4.500h11M6 4.500v-2h4v2M4 4.500l.6 9h6.800l.6-9M6.700 7v4M9.300 7v4" />,
  swap: <path d="M2.500 5.500h10l-2.500-2.500M13.500 10.500h-10l2.500 2.500" />,
  refresh: <path d="M13 8a5 5 0 11-1.500-3.600M13 2.500v2.800h-2.800" />,
  link: (
    <path d="M6.800 9.200a2.800 2.800 0 004 0l2-2a2.800 2.800 0 00-4-4l-.7.7M9.200 6.800a2.800 2.800 0 00-4 0l-2 2a2.800 2.800 0 004 4l.7-.7" />
  ),
  info: (
    <>
      <circle cx="8" cy="8" r="6.200" />
      <path d="M8 7.200v4M8 4.800v.2" />
    </>
  ),
  settings: (
    <>
      <path d="M2 4.500h7M12 4.500h2M2 11.500h2M7 11.500h7" />
      <circle cx="10.500" cy="4.500" r="1.500" />
      <circle cx="5.500" cy="11.500" r="1.500" />
    </>
  ),
  offline: (
    <>
      <path d="M2 2l12 12M4.200 7.300A6 6 0 016 6.200M8.500 5.500a6 6 0 013.900 1.800M6 10a3 3 0 014 0M1.800 4.800A9.500 9.500 0 014 3.400M7.500 2.500a9.500 9.500 0 016.700 2.300" />
      <path d="M8 12.500v.2" />
    </>
  ),
  box: <path d="M2.500 5L8 2l5.500 3v6L8 14l-5.500-3V5zM2.500 5L8 8l5.500-3M8 8v6" />,
};

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  /** Accessible name; omit for decorative icons. */
  title?: string;
}

export function Icon({ name, size = 16, className, title }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

// Category pictograms on a 24px grid: schematic outlines of the parts.
const CATEGORY_PATHS: Record<Category, ReactNode> = {
  cpu: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="1" />
      <rect x="9.500" y="9.500" width="5" height="5" />
      <path d="M9 3v3M12 3v3M15 3v3M9 18v3M12 18v3M15 18v3M3 9h3M3 12h3M3 15h3M18 9h3M18 12h3M18 15h3" />
    </>
  ),
  motherboard: (
    <>
      <rect x="3.500" y="3.500" width="17" height="17" rx="1" />
      <rect x="6.500" y="6.500" width="5" height="5" />
      <path d="M14.500 6.500v6M17 6.500v6M6.500 15h7M6.500 17.500h11" />
      <circle cx="17" cy="15.300" r="0.900" />
    </>
  ),
  ram: (
    <>
      <path d="M2.500 8h19v8h-8l-.8-1.200h-1.400L10.500 16h-8V8z" />
      <path d="M6 10.500v2.500M9.500 10.500v2.500M14.500 10.500v2.500M18 10.500v2.500M5 16v2.500M8 16v2.500M16 16v2.500M19 16v2.500" />
    </>
  ),
  gpu: (
    <>
      <path d="M2.500 5v15M2.500 7h18a1 1 0 011 1v8a1 1 0 01-1 1h-18" />
      <circle cx="9" cy="12" r="2.800" />
      <circle cx="16.500" cy="12" r="2.800" />
      <path d="M6 17v2.500h6V17" />
    </>
  ),
  psu: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <circle cx="9.500" cy="12" r="4" />
      <path d="M9.500 8v8M5.500 12h8M16.500 9h2M16.500 12h2M16.500 15h2" />
    </>
  ),
  case: (
    <>
      <rect x="6" y="2.500" width="12" height="19" rx="1" />
      <path d="M9 6h6M9 8.500h6" />
      <circle cx="12" cy="14.500" r="2.500" />
      <path d="M8 21.500v-1M16 21.500v-1" />
    </>
  ),
  cooler: (
    <>
      <circle cx="12" cy="12" r="8.500" />
      <circle cx="12" cy="12" r="1.600" />
      <path d="M12 10.400c-2.500-1.500-2.500-4.900 0-6.300 1.500 1.800 1.500 4.200 0 6.300zM13.400 12.800c2.600-1.400 5.500.3 5.500 3.200-2.300.4-4.400-.8-5.500-3.200zM10.600 12.800c0 3-2.900 4.600-5.500 3.200.8-2.200 2.900-3.400 5.500-3.200z" />
    </>
  ),
  storage: (
    <>
      <rect x="4" y="3.500" width="16" height="17" rx="1.500" />
      <circle cx="12" cy="10.500" r="4" />
      <circle cx="12" cy="10.500" r="0.800" />
      <path d="M7 17.500h4M15.500 17.500h1.500" />
    </>
  ),
};

export function CategoryIcon({ category, size = 24 }: { category: Category; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.400"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {CATEGORY_PATHS[category]}
    </svg>
  );
}
