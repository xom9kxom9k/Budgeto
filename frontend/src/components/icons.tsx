import type { SVGProps } from "react";

export type IconProps = SVGProps<SVGSVGElement>;

/** Единая геометрия для всех иконок: 24px сетка, штрих 1.6, скруглённые концы. */
function Icon({ className = "h-5 w-5", children, ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export function IconLogo(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3" y="3" width="18" height="18" rx="5.5" />
      <path d="M7.5 14.75 10.75 11.5l2.25 2.25L16.5 9.5" />
    </Icon>
  );
}

export function IconChart(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 20h16" />
      <path d="M7.5 20v-5.5M12 20V8M16.5 20v-8.5" />
    </Icon>
  );
}

export function IconArrows(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M7 20V4m0 0L4 7m3-3 3 3" />
      <path d="M17 4v16m0 0 3-3m-3 3-3-3" />
    </Icon>
  );
}

export function IconWallet(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 9A3 3 0 0 1 6.5 6h11A3 3 0 0 1 20.5 9v7a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V9Z" />
      <path d="M20.5 11.5h-2.75a1.75 1.75 0 0 0 0 3.5h2.75" />
    </Icon>
  );
}

export function IconTag(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 10.2V5.5a2 2 0 0 1 2-2h4.7a2 2 0 0 1 1.42.59l8.3 8.3a2 2 0 0 1 0 2.82l-4.7 4.7a2 2 0 0 1-2.82 0l-8.3-8.3a2 2 0 0 1-.6-1.41Z" />
      <circle cx="7.9" cy="7.9" r="1.3" />
    </Icon>
  );
}

export function IconTarget(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function IconRepeat(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M16.5 3.5 20 7l-3.5 3.5" />
      <path d="M20 7H8.5A4.5 4.5 0 0 0 4 11.5v1" />
      <path d="M7.5 20.5 4 17l3.5-3.5" />
      <path d="M4 17h11.5a4.5 4.5 0 0 0 4.5-4.5v-1" />
    </Icon>
  );
}

export function IconDebt(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.5" y="5.5" width="17" height="13" rx="3" />
      <path d="M7.5 10.5h9M7.5 14h5" />
      <path d="M17 3.5v4M15 5.5h4" />
    </Icon>
  );
}

export function IconPlus(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 5v14M5 12h14" />
    </Icon>
  );
}

export function IconClose(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    </Icon>
  );
}

export function IconPencil(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M16.2 4.3a1.9 1.9 0 0 1 2.7 0l.8.8a1.9 1.9 0 0 1 0 2.7L8.8 18.7l-4.3 1 1-4.3L16.2 4.3Z" />
      <path d="M15 5.5 18.5 9" />
    </Icon>
  );
}

export function IconTrash(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 7h15" />
      <path d="M9.5 7V5.6a1.6 1.6 0 0 1 1.6-1.6h1.8a1.6 1.6 0 0 1 1.6 1.6V7" />
      <path d="M6.5 7l.8 11.1A2 2 0 0 0 9.3 20h5.4a2 2 0 0 0 2-1.9L17.5 7" />
      <path d="M10.5 11v5M13.5 11v5" />
    </Icon>
  );
}

export function IconArchive(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.5" y="4.5" width="17" height="4" rx="1.6" />
      <path d="M5 8.5v9A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5v-9" />
      <path d="M10 12.5h4" />
    </Icon>
  );
}

export function IconRestore(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 11.5a8 8 0 1 1 2.4 5.7" />
      <path d="M4 20v-5h5" />
    </Icon>
  );
}

export function IconPause(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9.5 5.5v13M14.5 5.5v13" />
    </Icon>
  );
}

export function IconPlay(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 5.6a.6.6 0 0 1 .92-.5l9.1 6.4a.6.6 0 0 1 0 1l-9.1 6.4a.6.6 0 0 1-.92-.5V5.6Z" />
    </Icon>
  );
}

export function IconMoon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20.5 13.4A8.6 8.6 0 0 1 10.6 3.5a8.6 8.6 0 1 0 9.9 9.9Z" />
    </Icon>
  );
}

export function IconSun(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.2M12 19.3v2.2M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6" />
    </Icon>
  );
}

export function IconTrendUp(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 16.5 9 11l3.5 3.5L20.5 6.5" />
      <path d="M20.5 11.5v-5h-5" />
    </Icon>
  );
}

export function IconTrendDown(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 7.5 9 13l3.5-3.5 8 8" />
      <path d="M20.5 12.5v5h-5" />
    </Icon>
  );
}

export function IconArrowRight(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 12h15m0 0-5.5-5.5M19.5 12 14 17.5" />
    </Icon>
  );
}

export function IconCalendar(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3.2" />
      <path d="M3.5 10h17M8 3.5v3M16 3.5v3" />
    </Icon>
  );
}

export function IconFilter(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 6.5h16M7 12h10M10 17.5h4" />
    </Icon>
  );
}

export function IconInbox(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 13.5h4l1.4 2.4h6.2l1.4-2.4h4" />
      <path d="M6.4 4.5h11.2l2.9 9v3.9a2.6 2.6 0 0 1-2.6 2.6H6.1a2.6 2.6 0 0 1-2.6-2.6v-3.9l2.9-9Z" />
    </Icon>
  );
}

export function IconUpload(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 16.5V4.5" />
      <path d="M8 8.5 12 4.5 16 8.5" />
      <path d="M4.5 14.5v2.5A2.5 2.5 0 0 0 7 19.5h10a2.5 2.5 0 0 0 2.5-2.5v-2.5" />
    </Icon>
  );
}

export function IconDownload(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 4.5v12" />
      <path d="M8 12.5 12 16.5 16 12.5" />
      <path d="M4.5 19.5h15" />
    </Icon>
  );
}

export function IconChevronDown(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m6 9 6 6 6-6" />
    </Icon>
  );
}

export function IconChevronLeft(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m15 6-6 6 6 6" />
    </Icon>
  );
}

export function IconChevronRight(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m9 6 6 6-6 6" />
    </Icon>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 12.5 9.5 17 19 7" />
    </Icon>
  );
}
