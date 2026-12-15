export function Skeleton({ label, rows = 3 }: { label?: string; rows?: number }) {
  return <span className="ui-skeleton" role={label ? 'status' : undefined} aria-label={label} aria-hidden={!label}>
    {Array.from({ length: rows }, (_, index) => <span key={index} />)}
  </span>;
}
