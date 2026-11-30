export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 15.5 9.5 4l6 3.5 4.5 7-5 5.5z" fill="var(--bg-3)" stroke="var(--t2)" strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M9.5 4 11 12l-7 3.5M11 12l9 2.5M11 12l4.5-4.5" stroke="var(--t3)" strokeWidth="0.9" fill="none" />
      <path d="M19.5 3.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" fill="var(--spark)" />
    </svg>
  );
}
