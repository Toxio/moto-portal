export function RiderAvatar({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('');
  return (
    <span
      aria-hidden="true"
      className="relative grid size-12 shrink-0 place-items-center rounded-full border border-sky-300/25 bg-slate-800 font-semibold text-sky-100 sm:size-14"
    >
      {initials}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="absolute -right-1 -bottom-1 size-5 rounded-full bg-sky-200 p-0.5 text-slate-900"
      >
        <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" />
        <circle cx="12" cy="10" r="2" />
      </svg>
    </span>
  );
}
