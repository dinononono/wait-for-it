const paths = {
  play: (
    <path
      d="M5 3.86a1.15 1.15 0 0 1 1.74-1l14 8.15a1.15 1.15 0 0 1 0 1.98l-14 8.15a1.15 1.15 0 0 1-1.74-1z"
      fill="currentColor"
      stroke="none"
    />
  ),
  pause: <path d="M5 3h4.7v18H5zm9.3 0H19v18h-4.7z" fill="currentColor" stroke="none" />,
  undo: <path d="m8.1 4.7-5.3 5.2 5.3 5.2M3.2 9.9h11.5c4.4 0 6.5 2.1 6.5 5.2s-2.1 5.1-6.5 5.1h-3.2" />,
  redo: <path d="m15.9 4.7 5.3 5.2-5.3 5.2m4.9-5.2H9.3c-4.4 0-6.5 2.1-6.5 5.2s2.1 5.1 6.5 5.1h3.2" />,
  download: <path d="M12 2.8v12m-4.8-4.6 4.8 4.9 4.8-4.9M4 15.4v4.8h16v-4.8" />,
  folder: (
    <path d="M2.6 18.3V5.5c0-.8.6-1.5 1.4-1.5h5l2.4 2.7H20c.8 0 1.4.7 1.4 1.5v1.4M2.6 18.3c0 1 .5 1.7 1.5 1.7h14.2c.9 0 1.3-.4 1.6-1.4L22 11H5.2z" />
  ),
  close: <path d="m5.5 5.5 13 13m0-13-13 13" />,
  chevron: <path d="m6.5 9.4 5.5 5.5 5.5-5.5" />,
  back: <path d="M14.5 5.7 8.2 12l6.3 6.3" />,
  next: <path d="m9.5 5.7 6.3 6.3-6.3 6.3" />,
  left: <path d="M20 12H4m6-6-6 6 6 6" />,
  right: <path d="M4 12h16m-6-6 6 6-6 6" />,
  list: <path d="M3 5.5h1M3 12h1m-1 6.5h1M8 5.5h13M8 12h13M8 18.5h13" />,
  edit: (
    <path d="M4 15.2 15.6 3.6a2.2 2.2 0 0 1 3.1 0l1.7 1.7a2.2 2.2 0 0 1 0 3.1L8.8 20 3 21zM13.6 5.6l4.8 4.8" />
  ),
  check: <path d="m3.8 12.4 5.7 5.4L20.7 6.5" />,
  volume: (
    <path d="m3 9 4.2-.1 5.2-4.3v14.8L7.2 15H3zM16 8.6a5.3 5.3 0 0 1 0 6.8m2.9-9.6a9.4 9.4 0 0 1 0 12.4" />
  ),
  muted: <path d="m3 9 4.2-.1 5.2-4.3v14.8L7.2 15H3zm13.3 0 5.6 6m0-6-5.6 6" />,
  full: <path d="M3.6 9V3.6H9M15 3.6h5.4V9m0 6v5.4H15m-6 0H3.6V15" />,
  restore: <path d="M9 3.6V9H3.6m16.8 0H15V3.6M15 20.4V15h5.4M3.6 15H9v5.4" />,
  keys: (
    <>
      <rect x="1.6" y="5" width="20.8" height="14" rx="2" />
      <path
        strokeWidth="1.8"
        d="M5.3 9h.2m4.1 0h.2m4.1 0h.2m4.1 0h.2M5.3 12h.2m4.1 0h.2m4.1 0h.2m4.1 0h.2M8.6 15.3h6.8"
      />
    </>
  ),
  lock: (
    <>
      <rect x="5.3" y="10.4" width="13.4" height="10" rx="2" />
      <path d="M8 10.4V7a4 4 0 0 1 8 0v3.4" />
    </>
  ),
  restart: <path d="M3.8 10a8.3 8.3 0 1 1 .3 5M4 4v6h6" />,
  mark: (
    <>
      <circle cx="12" cy="12" r="8.7" />
      <circle cx="12" cy="12" r="4.2" stroke="none" fill="currentColor" />
    </>
  ),
  warning: (
    <>
      <path d="M11 4.2a1.2 1.2 0 0 1 2 0L22 19a1.1 1.1 0 0 1-1 1.7H3A1.1 1.1 0 0 1 2 19ZM12 9v5" />
      <circle cx="12" cy="17.3" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  search: (
    <>
      <circle cx="10" cy="10" r="6.7" />
      <path d="m15.1 15.1 5.5 5.5" />
    </>
  ),
  film: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="1.5" />
      <path d="m10.5 9 4.5 3-4.5 3z" fill="currentColor" />
    </>
  ),
  srt: (
    <>
      <rect x="2.5" y="4" width="19" height="16" rx="1.5" />
      <path d="M6 12h5m3 0h4M6 15.5h12" />
    </>
  ),
}
export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  )
}
export function SpaceGlyph() {
  return (
    <svg
      viewBox="0 0 48 15"
      width="46"
      height="15"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 3v9h44V3" />
    </svg>
  )
}
