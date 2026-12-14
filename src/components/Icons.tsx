const paths = {
  '2D': 'M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18',
  Terrain: 'm2 16 6-10 6 10 3-5 5 8H2zM6 10l2 1 2-1',
  Torus: 'M22 12a10 7 0 1 1-20 0 10 7 0 1 1 20 0M16 11a4 2.3 0 1 1-8 0 4 2.3 0 1 1 8 0',
  Sphere:
    'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 12a4 10 0 1 1-8 0 4 10 0 1 1 8 0M2 12q10 6 20 0',
  Save: 'M6 21V4q0-2 2-2h8q2 0 2 2v17l-6-4z',
  PNG: 'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
  Expand: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  Exit: 'M3 9h6V3M15 3v6h6M21 15h-6v6M9 21v-6H3',
  Rotate: 'M17 6c-8-4-17 1-15 8 1 3 4 4 8 5m-3-4 3 4-4 2M16 6h5V1m0 5q-2-2-5-3M14 19q8-2 8-9',
  Auto: 'M3 10a9 9 0 1 1 1 7M3 4v6h6M10 9l5 3-5 3z',
  Draw: 'm9 13 9-10q3-2 3 2l-9 11M4 16a4 4 0 1 1 7 3q-2 3-9 2 2-2 2-5z',
  Reset: 'M3 4v6h6M3 10a9 9 0 1 1 2 8',
  Random: 'M3 6h3c5 0 6 12 11 12h4m-4-4 4 4-4 4M3 18h3q2 0 4-4m4-5q2-3 4-3h3m-4 4 4-4-4-4',
  Pattern:
    'M5 20Q-2 12 5 5T20 6M9 20Q2 12 8 8T20 12Q21 16 22 17M16 21Q5 12 12 11Q15 10 16 14L19 19',
  Surface: 'm2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  Sensors: 'M2 10v4M7 6v12M12 2v20M17 7v10M22 9v6',
  tune: 'M3 8h4m4 0h10M3 16h10m4 0h4M11 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 16a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  down: 'm6 9 6 6 6-6',
  check: 'm4 12 5 5L20 6',
  Pause: 'M8 5v14M16 5v14',
  Resume: 'M6 4v16l13-8z',
  light:
    'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2M12 21v2M1 12h2M21 12h2M4 4l1 1M19 19l1 1M4 20l1-1M19 5l1-1',
};
export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === 'Resume' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={name === 'Pause' ? 3.7 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Logo() {
  return (
    <svg
      width="35"
      height="35"
      viewBox="0 0 36 36"
      fill="none"
      stroke="var(--accent)"
      strokeWidth="2.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 12Q7 4 17 3M23 4C31 6 31 15 23 16C12 18 16 32 5 26M3 20C11 22 9 8 19 9Q21 9 22 10M11 32C24 33 17 21 29 20Q33 20 32 16M24 32Q26 27 31 26" />
    </svg>
  );
}
