export function Shield({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path fill="var(--color-amber)" d="M6 4h52v36c0 14-11 21-26 24C17 61 6 54 6 40V4z" />
      <path fill="var(--color-asphalt)" d="M12 10h40v28c0 10-8.4 15.4-20 18C20.4 53.4 12 48 12 38V10z" />
      <text x="32" y="34" textAnchor="middle" fill="var(--color-amber)" fontFamily="Barlow Condensed, Arial Narrow, sans-serif" fontSize="18" fontWeight="700">
        832
      </text>
    </svg>
  );
}
