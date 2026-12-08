import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

/** Line icons drawn for this site: square caps and joins, like the components. */
function Icon({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export function OpenBookIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 6.6C10.2 5.3 7.9 4.7 4 4.7v13.1c3.9 0 6.2.6 8 1.9 1.8-1.3 4.1-1.9 8-1.9V4.7c-3.9 0-6.2.6-8 1.9Z" />
      <path d="M12 6.6v13.1" />
    </Icon>
  );
}

export function BallotIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8.5 12.5V4.2h7v8.3" />
      <path d="m10.2 8.3 1.3 1.3 2.3-2.5" />
      <path d="M4 12.5h16v7.3H4Z" />
    </Icon>
  );
}

/** Opens somewhere outside the site. */
export function ExternalIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M13.5 4.5h6v6" />
      <path d="m19.5 4.5-8 8" />
      <path d="M17 13.5v6H4.5V7H10.5" />
    </Icon>
  );
}

/** Google's "G", as its sign-in guidelines ask for on Google buttons. */
export function GoogleMark(props: IconProps) {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true" focusable="false" {...props}>
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

export function ShelfIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 4.6h3v14.6H5Z" />
      <path d="M9.6 6.6h3v12.6h-3Z" />
      <path d="m14.4 7.4 2.9-.8 3.2 12-2.9.8Z" />
      <path d="M3 19.4h18" />
    </Icon>
  );
}

export function ListIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </Icon>
  );
}

export function CardsIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 4h12v14H6Z" />
      <path d="M8 21h8" />
    </Icon>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m4.5 12.5 5 5 10-11" />
    </Icon>
  );
}

export function CrossIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Icon>
  );
}

export function ChevronLeftIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m15 5-7 7 7 7" />
    </Icon>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m9 5 7 7-7 7" />
    </Icon>
  );
}

/** Take the whole screen. */
export function ExpandIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 9.5v-5h5M14.5 4.5h5v5M19.5 14.5v5h-5M9.5 19.5h-5v-5" />
    </Icon>
  );
}

/** Give the screen back. */
export function ShrinkIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9.5 4.5v5h-5M19.5 9.5h-5v-5M14.5 19.5v-5h5M4.5 14.5h5v5" />
    </Icon>
  );
}

/** Two arrows passing each other: swap the order of the choices. */
export function SwapIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 4v15M4.5 15.5 8 19l3.5-3.5" />
      <path d="M16 20V5M12.5 8.5 16 5l3.5 3.5" />
    </Icon>
  );
}

/** A page of a wall calendar: the meetings tab. */
export function CalendarIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 5.5h16v14H4Z" />
      <path d="M4 9.5h16" />
      <path d="M8.5 3.5v4M15.5 3.5v4" />
      <path d="M8 13.5h2M14 13.5h2M8 16.5h2" />
    </Icon>
  );
}

/** Someone there in person. */
export function PersonIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.7-4 3.4-6.2 7-6.2s6.3 2.2 7 6.2" />
    </Icon>
  );
}

/** Someone on a call: online. */
export function ScreenIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 5h16v11H4Z" />
      <path d="M8.5 20h7M12 16v4" />
    </Icon>
  );
}
