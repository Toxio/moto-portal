// Canonical catalogue spelling first, followed by Ukrainian and Russian search names.
const names = [
  ['Honda', 'Хонда'],
  ['Yamaha', 'Ямаха'],
  ['Suzuki', 'Сузукі', 'Сузуки'],
  ['Kawasaki', 'Кавасакі', 'Кавасаки'],
  ['BMW', 'БМВ'],
  ['Harley-Davidson', 'Харлі Девідсон', 'Харлей Дэвидсон', 'Харлей Девидсон'],
  ['Ducati', 'Дукаті', 'Дукати'],
  ['KTM', 'КТМ'],
  ['Triumph', 'Тріумф', 'Триумф'],
  ['Aprilia', 'Апрілія', 'Априлия'],
  ['Benelli', 'Бенеллі', 'Бенелли'],
  ['Bajaj', 'Баджадж'],
  ['Lifan', 'Ліфан', 'Лифан'],
  ['Geon', 'Геон'],
  ['Africa Twin', 'Африка Твін', 'Африка Твин'],
  ['Transalp', 'Трансальп', 'Трансалп'],
  ['Shadow', 'Шедоу', 'Шэдоу'],
  ['Hornet', 'Хорнет'],
  ['Gold Wing', 'Goldwing', 'Голд Вінг', 'Голд Винг', 'Голдвінг', 'Голдвинг'],
  ['Ninja', 'Ніндзя', 'Ниндзя'],
  ['Versys', 'Версіс', 'Версис'],
  ['V-Strom', 'Vstrom', 'Ві Стром', 'Ви Стром'],
  ['Bandit', 'Бандит'],
  ['Drag Star', 'Dragstar', 'Драг Стар', 'Драгстар'],
  ['Fat Boy', 'Фет Бой', 'Фэт Бой'],
];

const words = (value: string) =>
  value
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
const byName = new Map(
  names.flatMap((group) => group.map((name) => [words(name).join(' '), group] as const)),
);
const longest = Math.max(...Array.from(byName.keys(), (key) => key.split(' ').length));

export function motorcycleSearchNames(value: string) {
  return [...new Set([value.trim(), ...(byName.get(words(value).join(' ')) ?? [])])];
}

// Each part must match. Within a known name, any complete spelling may match.
export function motorcycleSearchParts(value: string) {
  const tokens = words(value);
  const parts: string[][] = [];
  for (let i = 0; i < tokens.length;) {
    let count = Math.min(longest, tokens.length - i);
    let group: string[] | undefined;
    while (count > 0) {
      group = byName.get(tokens.slice(i, i + count).join(' '));
      if (group) break;
      count--;
    }
    const variants = group ?? [tokens[i]];
    parts.push(variants);
    i += Math.max(count, 1);
  }
  return parts;
}

export function listingSearchExpression(value: string) {
  return motorcycleSearchParts(value)
    .map(
      (group) =>
        '(' +
        group
          .map(
            (name) =>
              '(' +
              words(name)
                .map((word) => word + ':*')
                .join(' & ') +
              ')',
          )
          .join(' | ') +
        ')',
    )
    .join(' & ');
}
