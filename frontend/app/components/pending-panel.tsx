export function PendingPanel({ message, rows = 0 }: { message: string; rows?: number }) {
  return (
    <div className="dashboard-pending" role="status" aria-atomic="true">
      {message}
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} aria-hidden="true" />
      ))}
    </div>
  );
}
