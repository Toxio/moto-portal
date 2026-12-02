const bikeIcons = [
  ['🏍️', 'Мотоцикл'],
  ['🏁', 'Финишный флаг'],
  ['🌍', 'Глобус'],
  ['⚙️', 'Шестерня'],
  ['🏔️', 'Горы'],
  ['🕰️', 'Часы'],
] as const;

export function BikeIconPicker({
  bikeIcon,
  onChange,
}: {
  bikeIcon: string;
  onChange: (icon: (typeof bikeIcons)[number][0]) => void;
}) {
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="mb-2 text-sm">Иконка мото</legend>
      {bikeIcons.map(([icon, name]) => (
        <label key={icon} title={name} className="cursor-pointer">
          <input
            type="radio"
            name="bikeIcon"
            className="peer sr-only"
            checked={bikeIcon === icon}
            aria-label={name}
            onChange={() => {
              onChange(icon);
            }}
          />
          <span
            aria-hidden="true"
            className="peer-checked:bg-accent/30 peer-checked:ring-accent inline-block rounded-lg bg-white/5 p-2 text-xl peer-checked:ring-2 peer-focus-visible:outline"
          >
            {icon}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
