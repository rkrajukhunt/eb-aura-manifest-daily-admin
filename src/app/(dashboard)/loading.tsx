export default function Loading() {
  return (
    <div className="loading" aria-busy aria-live="polite">
      <div className="skeleton skeleton-title" />
      <div className="stats">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton skeleton-stat" />
        ))}
      </div>
      <div className="skeleton skeleton-block" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
