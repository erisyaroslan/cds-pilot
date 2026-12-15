/** Compact figure card: icon tile, label and value side by side. */
const StatCard = ({ icon: Icon, label, value, hint, tone = 'tone-slate', loading }) => (
  <div className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-5 shadow-sm">
    <div className={`${tone} tone-tile flex h-11 w-11 shrink-0 items-center justify-center rounded-xl`}>
      <Icon size={20} strokeWidth={1.8} />
    </div>
    <div className="min-w-0">
      <p className="text-[13px] text-muted-foreground">{label}</p>
      {loading ? (
        <div className="mt-1.5 h-6 w-12 animate-pulse rounded bg-surface-hover" />
      ) : (
        <p className="truncate text-2xl font-semibold leading-tight tracking-tight tabular-nums">{value}</p>
      )}
      {hint && <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>}
    </div>
  </div>
);

export default StatCard;
