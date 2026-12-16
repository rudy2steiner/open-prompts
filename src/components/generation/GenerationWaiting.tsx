export function GenerationWaiting({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="flex h-full min-h-40 flex-col items-center justify-center gap-4 rounded-xl border
        border-[var(--border,#e7e5e4)] bg-[var(--surface2,#fafaf9)] px-4 text-[var(--text,#292524)]"
    >
      <div aria-hidden="true" className="relative grid size-12 place-items-center">
        <div className="absolute inset-0 rounded-full border-2 border-current opacity-10" />
        <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-[var(--amber,#b45309)] motion-safe:animate-spin" />
        <span className="text-xl leading-none text-[var(--amber,#b45309)]">✦</span>
      </div>
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}
