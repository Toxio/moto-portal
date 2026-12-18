// Canonical catalogue spelling first, followed by Ukrainian and Russian search names.
const names = [
  ['Honda', 'Хонда', 'Гонда'],
  ['Yamaha', 'Ямаха', 'Ямага'],
  ['Suzuki', 'Сузукі', 'Сузуки'],
  ['Kawasaki', 'Кавасакі', 'Кавасаки'],
  ['BMW', 'БМВ', 'Бэ Эм Вэ', 'Бі Ем Дабл Ю'],
  [
    'Harley-Davidson',
    'Harley Davidson',
    'Harley',
    'Харлей',
    'Харлі',
    'Харли',
    'Гарлі Девідсон',
    'Харлі Девідсон',
    'Харлей Девідсон',
    'Харлей Дэвидсон',
    'Харлей Девидсон',
  ],
  ['Ducati', 'Дукаті', 'Дукати'],
  ['KTM', 'КТМ'],
  ['Triumph', 'Тріумф', 'Триумф'],
  ['Aprilia', 'Апрілія', 'Априлия'],
  ['Benelli', 'Бенеллі', 'Бенелли'],
  ['Bajaj', 'Баджадж'],
  ['Lifan', 'Ліфан', 'Лифан'],
  ['Geon', 'Геон'],
  ['BRP', 'БРП', 'Бі Ар Пі', 'Би Ар Пи'],
  ['CFMOTO', 'CF Moto', 'СФМото', 'СФ Мото', 'Сі Еф Мото', 'Си Эф Мото'],
  ['Husqvarna', 'Хускварна', 'Хускварна Мото', 'Гускварна'],
  ['Indian', 'Індіан', 'Индиан', 'Індіен'],
  ['Jawa', 'Ява', 'Джава'],
  ['Kovi', 'Кові', 'Кови'],
  ['Loncin', 'Лонсін', 'Лонцін', 'Лонсин', 'Лончин'],
  ['Moto Guzzi', 'MotoGuzzi', 'Мото Гуцці', 'Мото Гуцци', 'Мото Гуззі', 'Мото Гуззи'],
  ['Piaggio', 'Піаджо', 'Пьяджо', 'Пиаджо', 'П’яджо'],
  ['Royal Enfield', 'Роял Енфілд', 'Роял Энфилд', 'Роял Енфилд', 'Роял Енфільд'],
  ['Viper', 'Вайпер', 'Віпер', 'Випер'],
  ['Zero', 'Зеро', 'Зіро', 'Зиро'],
  ['Днепр', 'Дніпро', 'Dnepr', 'Dnipro', 'Dnieper'],
  ['Другое', 'Інше', 'Інша марка', 'Другая марка'],
  ['Alpha', 'Альфа', 'Alfa'],
  ['BSE', 'БСЕ', 'Бі Ес І', 'Би Эс И'],
  ['Hyosung', 'Хьосунг', 'Хёсунг', 'Хйосунг', 'Хіосунг', 'Хиосунг'],
  ['Shineray', 'Шинерай', 'Шінерей', 'Шинерей', 'Шайнерей'],
  ['Spark', 'Спарк'],
  ['Tekken', 'Теккен', 'Текен'],
  ['Райдер', 'Rider', 'Raider'],
  ['Хупер', 'Hooper'],
  ['Voge', 'Воге', 'Водж'],
  ['Zontes', 'Зонтес', 'Зонтэс'],
  ['QJMotor', 'QJ Motor', 'Кью Джей Мотор', "К'ю Джей Мотор"],
  ['Kayo', 'Кайо', 'Кайо Мото'],
  ['Zongshen', 'Зонгшен', 'Зонгшенг'],
  ['Musstang', 'Мустанг', 'Mustang'],
  ['Forte', 'Форте'],
  ['Fada', 'Фада'],
  ['SkyMoto', 'Sky Moto', 'Скай Мото', 'Скаймото'],
  ['Kymco', 'Кимко', 'Кімко'],
  ['SYM', 'Сим', 'Сім'],
  ['Vespa', 'Веспа'],
  ['Gilera', 'Джилера', 'Жилера'],
  ['Peugeot', 'Пежо'],
  ['Malaguti', 'Малагути', 'Малагуті'],
  ['Derbi', 'Дерби', 'Дербі'],
  ['MV Agusta', 'МВ Агуста', 'МВ Аґуста'],
  ['Moto Morini', 'Мото Морини', 'Мото Моріні'],
  ['Bimota', 'Бимота', 'Бімота'],
  ['Husaberg', 'Хусаберг', 'Гусаберг'],
  ['GasGas', 'Gas Gas', 'Газгаз', 'Газ Газ', 'Гасгас'],
  ['Beta', 'Бета'],
  ['Sherco', 'Шерко'],
  ['Rieju', 'Риеху', 'Рієху'],
  ['Fantic', 'Фантик', 'Фантік'],
  ['Brixton', 'Брикстон', 'Брікстон'],
  ['Benda', 'Бенда'],
  ['Keeway', 'Кивей', 'Ківей', 'Кивэй'],
  ['TVS', 'ТВС', 'Ті Ві Ес'],
  ['Hero', 'Хиро', 'Хіро'],
  ['Mahindra', 'Махиндра', 'Махіндра'],
  ['Can-Am', 'Can Am', 'Canam', 'Кан Ам', 'Кен Ам'],
  ['Victory', 'Виктори', 'Вікторі'],
  ['Buell', 'Бьюэлл', 'Бьюэл', "Б'юелл"],
  ['Norton', 'Нортон'],
  ['BSA', 'БСА'],
  ['Ural', 'Урал'],
  ['ИЖ', 'ІЖ', 'Izh', 'IZH'],
  ['Минск', 'Мінськ', 'Minsk', 'M1NSK'],
  ['ČZ', 'CZ', 'Чезет'],
  ['Baltmotors', 'Балтмоторс'],
  ['Stels', 'Стелс'],
  ['Avantis', 'Авантис', 'Авантіс'],
  ['Regulmoto', 'Регулмото'],
  ['Motoland', 'Мотоленд', 'Мотолэнд'],
  ['Haojue', 'Хаоджуе', 'Хаоджюэ'],
  ['Kove', 'Кове'],
  ['Energica', 'Энерджика', 'Енерджика'],
  ['Sur-Ron', 'Surron', 'Суррон', 'Сур Рон'],
  ['Talaria', 'Таларія', 'Талария'],
  ['Africa Twin', 'Африка Твін', 'Африка Твин'],
  ['Transalp', 'Трансальп', 'Транс Альп', 'Трансалп'],
  ['Shadow', 'Шедоу', 'Шэдоу'],
  ['Hornet', 'Хорнет', 'Горнет'],
  ['Gold Wing', 'Goldwing', 'Голд Вінг', 'Голд Винг', 'Голдвінг', 'Голдвинг'],
  ['Ninja', 'Ніндзя', 'Ниндзя'],
  ['Versys', 'Версіс', 'Версис'],
  ['V-Strom', 'Vstrom', 'Ві Стром', 'Ви Стром'],
  ['Bandit', 'Бандит'],
  ['Drag Star', 'Dragstar', 'Драг Стар', 'Драгстар'],
  ['Fat Boy', 'Фет Бой', 'Фэт Бой'],
  ['Rebel', 'Ребел', 'Ребель'],
  ['Fireblade', 'Fire Blade', 'Фаерблейд', 'Фаєрблейд', 'Файрблейд'],
  ['Varadero', 'Варадеро'],
  ['Crossrunner', 'Cross Runner', 'Кросранер', 'Кроссраннер'],
  ['Crosstourer', 'Cross Tourer', 'Кростурер', 'Кросстурер'],
  ['Deauville', 'Довиль', 'Довіль'],
  ['Pan European', 'Pan-European', 'Пан Європіан', 'Пан Европан', 'Пан Европиан'],
  ['Super Cub', 'Супер Каб', 'Суперкаб'],
  ['Forza', 'Форза', 'Форца'],
  ['Dio', 'Діо', 'Дио'],
  ['Grom', 'Гром'],
  ['Fazer', 'Фазер', 'Фейзер'],
  ['Tenere', 'Ténéré', 'Тенере'],
  ['Tracer', 'Трейсер', 'Трейсэр'],
  ['Virago', 'Вираго', 'Віраго'],
  ['Diversion', 'Диверсия', 'Диверсія', 'Диверсион'],
  ['Midnight Star', 'Миднайт Стар', 'Міднайт Стар'],
  ['Majesty', 'Маджесты', 'Маджести', 'Маджесті'],
  ['Aerox', 'Аэрокс', 'Аерокс'],
  ['TMAX', 'T-Max', 'Тмакс', 'Т Макс'],
  ['NMAX', 'N-Max', 'Нмакс', 'Н Макс'],
  ['XMAX', 'X-Max', 'Хмакс', 'Ікс Макс', 'Икс Макс'],
  ['V Max', 'Vmax', 'Вимакс', 'Вімакс'],
  ['Burgman', 'Бургман', 'Бергман'],
  ['Hayabusa', 'Хаябуса', 'Гаябуса'],
  ['Intruder', 'Интрудер', 'Інтрудер'],
  ['Boulevard', 'Бульвар', 'Булевард'],
  ['Djebel', 'Джебел', 'Джебель'],
  ['Katana', 'Катана'],
  ['Vulcan', 'Вулкан'],
  ['Z900', 'Z 900', 'Зет 900', 'З900'],
  ['Z650', 'Z 650', 'Зет 650', 'З650'],
  ['Concours', 'Конкур', 'Конкурс'],
  ['Eliminator', 'Элиминатор', 'Елімінатор'],
  ['Monster', 'Монстер', 'Монстр'],
  ['Diavel', 'Диавель', 'Діавель', 'Діавел'],
  ['Panigale', 'Панигале', 'Паніґале', 'Панігалє', 'Паніґалє'],
  ['Multistrada', 'Мультистрада', 'Мультістрада'],
  ['Scrambler', 'Скремблер', 'Скрэмблер'],
  ['DesertX', 'Desert X', 'Дезерт Ікс', 'Дезерт Икс'],
  ['Hypermotard', 'Гипермотард', 'Гіпермотард'],
  ['Duke', 'Дюк'],
  ['Super Duke', 'Superduke', 'Супер Дюк', 'Супердюк'],
  ['Adventure', 'Адвенчер', 'Адвенчур', 'Едвенчер'],
  ['Tiger', 'Тайгер', 'Тайґер'],
  ['Bonneville', 'Бонневиль', 'Бонневілль', 'Бонневіль'],
  ['Trident', 'Трайдент', 'Тридент'],
  ['Street Triple', 'Стрит Трипл', 'Стріт Тріпл'],
  ['Speed Triple', 'Спид Трипл', 'Спід Тріпл'],
  ['Speedmaster', 'Спидмастер', 'Спідмастер'],
  ['Rocket', 'Рокет'],
  ['Daytona', 'Дайтона', 'Дейтона'],
  ['Sportster', 'Спортстер'],
  ['Softail', 'Софтейл', 'Софтэйл'],
  ['Fat Bob', 'Фэт Боб', 'Фет Боб'],
  ['Street Bob', 'Стрит Боб', 'Стріт Боб'],
  ['Street Glide', 'Стрит Глайд', 'Стріт Глайд'],
  ['Road Glide', 'Роуд Глайд'],
  ['Road King', 'Роуд Кинг', 'Роуд Кінг'],
  ['Electra Glide', 'Электра Глайд', 'Електра Глайд'],
  ['Dyna', 'Дайна'],
  ['Scout', 'Скаут'],
  ['Chief', 'Чиф', 'Чіф'],
  ['Chieftain', 'Чифтейн', 'Чіфтейн'],
  ['Himalayan', 'Гималаян', 'Гімалаян'],
  ['Meteor', 'Метеор'],
  ['Interceptor', 'Интерцептор', 'Інтерцептор'],
  ['Continental GT', 'Континенталь ГТ', 'Контіненталь ГТ'],
  ['Pulsar', 'Пульсар'],
  ['Dominar', 'Доминар', 'Домінар'],
  ['Boxer', 'Боксер'],
  ['Svartpilen', 'Свартпилен', 'Свартпілен'],
  ['Vitpilen', 'Витпилен', 'Вітпілен'],
  ['Norden', 'Норден'],
  ['Tuareg', 'Туарег'],
  ['Tuono', 'Туоно'],
  ['Shiver', 'Шивер', 'Шівер'],
  ['Leoncino', 'Леончино', 'Леончіно'],
  ['Aquila', 'Аквила', 'Аквіла'],
  ['Nitrox', 'Нитрокс', 'Нітрокс'],
  ['Dakar', 'Дакар'],
];

// Common model indices appear both joined and separated in imported listings.
const modelCodes: [string, string[], string[]][] = [
  ['CRF', ['ЦРФ', 'СРФ'], ['250L', '300L', '450R', '1000L', '1100L']],
  ['NC', ['НС', 'Ен Сі', 'Эн Си'], ['700X', '750X']],
  ['CBF', ['СБФ'], ['500', '600', '1000']],
  ['VFR', ['ВФР', 'Вифер', 'Віфер'], ['750', '800', '800X', '1200F', '1200X']],
  ['ST', ['СТ'], ['1100', '1300']],
  ['PCX', ['ПСХ', 'Пі Сі Ікс'], ['125', '150', '160']],
  ['YBR', ['ЮБР', 'ЙБР', 'УБР'], ['125', '250']],
  ['FZ', ['ФЗ'], ['1', '6', '8']],
  ['XSR', ['ХСР'], ['125', '700', '900']],
  ['ER', ['ЕР', 'ЭР'], ['6N', '6F']],
  ['ZX', ['ЗХ', 'Зет Ікс', 'Зет Икс'], ['6R', '10R', '14R']],
  ['DR', ['ДР'], ['350', '650', '800']],
  ['RC', ['РЦ', 'Ар Сі', 'Ар Си'], ['125', '200', '390']],
  ['EXC', ['ЕХС', 'ЭХС'], ['250', '300', '350', '450', '500']],
  ['TRK', ['ТРК'], ['502', '502X', '702', '702X']],
  ['RS', ['РС', 'Ер Ес'], ['125', '457', '660']],
  ['MT', ['МТ', 'Ем Ті', 'Эм Ти'], ['03', '07', '09', '10']],
  ['CB', ['СБ', 'Сі Бі', 'Си Би'], ['400', '500F', '500X', '650R', '750']],
  [
    'CBR',
    ['СБР', 'Сі Бі Ер', 'Си Би Эр'],
    ['125R', '250R', '500R', '600', '600RR', '650R', '1000RR'],
  ],
  ['YZF-R', ['R', 'Р', 'Ер', 'Эр', 'YZF R', 'ЯЗФ Р', 'Ігрек Зет Еф Ер'], ['1', '3', '6', '7']],
  ['GSX-R', ['GSXR', 'Джиксер', 'Джіксер'], ['600', '750', '1000']],
  ['SV', ['СВ', 'Ес Ві'], ['650', '1000']],
  ['GSR', ['ГСР'], ['400', '600', '750']],
  ['R', ['Р', 'Ер', 'Эр'], ['1200GS', '1250GS', '1300GS']],
  ['S', ['С', 'Ес', 'Эс'], ['1000RR', '1000XR']],
  ['F', ['Ф', 'Еф', 'Эф'], ['650GS', '750GS', '800GS', '850GS', '900GS', '900R', '900XR']],
];
for (const [prefix, aliases, numbers] of modelCodes) {
  for (const number of numbers) {
    const spaced = number.replace(/(\d)([A-Z])/, '$1 $2');
    names.push([
      ...new Set(
        [prefix, ...aliases].flatMap((p) => [
          p + number,
          p + '-' + number,
          p + ' ' + number,
          p + ' ' + spaced,
          p + spaced,
        ]),
      ),
    ]);
  }
}

const words = (value: string) =>
  value
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
const byName = new Map(
  names.flatMap((group) => group.map((name) => [words(name).join(' '), group] as const)),
);
const longest = Math.max(...Array.from(byName.keys(), (key) => key.split(' ').length));

const caseEndings = [
  ['у', 'а'], ['ою', 'а'], ['ой', 'а'], ['ы', 'а'], ['и', 'а'], ['і', 'а'],
  ['ю', 'я'], ['ї', 'я'], ['ею', 'я'], ['я', 'й'], ['ю', 'й'],
] as const;

// Resolve case endings only against known catalogue aliases. Leave other product words intact.
function lookupName(key: string) {
  const exact = byName.get(key);
  if (exact) return exact;
  // Prefer known spellings when a token could also be an inflection of another name.
  if (!/^[а-яёіїєґ]{3,}$/u.test(key)) return;
  for (const [ending, nominative] of caseEndings) {
    if (!key.endsWith(ending)) continue;
    const group = byName.get(key.slice(0, -ending.length) + nominative);
    if (group) return group;
  }
}

// Strip conversational introductions only at the start; keep all product constraints.
export function listingSearchTerm(value: string) {
  const text = value.trim();
  return text.replace(
    /^(?:(?:мені|мне|я)\s+)?(?:потріб(?:ен|на|не|ні)|нуж(?:ен|на|но|ны)|шукаю|ищу|куплю|хочу\s+(?:купити|купить))\s+(?=[\p{L}\p{N}])/iu,
    '',
  );
}

export function requestedMotorcycleName(value: string) {
  const term = listingSearchTerm(value);
  if (term !== value.trim()) return lookupName(words(term).join(' '))?.[0];
}

export function motorcycleSearchNames(value: string) {
  return [...new Set([value.trim(), ...(lookupName(words(value).join(' ')) ?? [])])];
}

// Each part must match. Within a known name, any complete spelling may match.
export function motorcycleSearchParts(value: string) {
  const tokens = words(value);
  const parts: string[][] = [];
  for (let i = 0; i < tokens.length;) {
    let count = Math.min(longest, tokens.length - i);
    let group: string[] | undefined;
    while (count > 0) {
      group = lookupName(tokens.slice(i, i + count).join(' '));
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
