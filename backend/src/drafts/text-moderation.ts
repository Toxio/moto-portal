import { DraftError } from './access.js';
import type { DraftFields } from './schema.js';

// Match whole words or inflected stems. A substring search would also match «страхуй».
const cyrillicProfanity = [
  /^(?:на|по|ни|до|за|о|от|рас|при)?ху(?:й|я|ю|е|и|є|ї)[а-яіїєґ]*$/u,
  /^(?:рас|раз|роз|на|по|про|до|за|от|від|у|вы|ви|пере)?п[иеі]зд[а-яіїєґ]*$/u,
  /^(?:на|за|до|пере|про|по|вы|ви|разъ?|розъ?|отъ?|съ?|во?зъ?|подъ?)?[еє]б(?:а[тлнш]|уч|ищ|ош|ну|ан|ло|лан|ли|еш|ет|ут|ись|ит|у$)[а-яіїєґ]*$/u,
  /^(?:на|за|до|про|по|ви|пере)?(?:їб|йоб)(?:а[тлнш]|уч|ну|ан|ло|еш|ет|ут|у$)[а-яіїєґ]*$/u,
  /^(?:долбоеб|довбойоб|мудак|мудило|залуп)[а-яіїєґ]*$/u,
  /^(?:сука|суки|суку|сукою|сукой|сучара|сучари)$/u,
  /^бл(?:я|е)(?:ть|д(?:ь|и|ю|ей|ям|ина|ство|ский|ская|ський|ська|і))?$/u,
];

const englishProfanity = [
  /^(?:mother)?fuck(?:s|ed|ing|ers?|heads?|faces?|wits?|ups?|ery)?$/,
  /^(?:bull|horse|dog|chicken|dip|jack|bat)?shit(?:s|ty|tier|tiest|ting|ted|heads?|bags?|shows?)?$/,
  /^bitch(?:es|ed|ing|y)?$/,
  /^(?:assholes?|arseholes?|dickheads?|dickwads?|cocksuckers?|cunts?|twats?|wankers?|bastards?)$/,
];

const lookalikes: Record<string, string> = {
  a: 'а',
  b: 'в',
  c: 'с',
  e: 'е',
  i: 'і',
  k: 'к',
  m: 'м',
  o: 'о',
  p: 'р',
  t: 'т',
  x: 'х',
  y: 'у',
  '0': 'о',
  '3': 'з',
};

function bannedWord(text: string) {
  // Permit separators inside a token but also inspect each ordinary word in hyphenated titles.
  for (const [compound] of text.matchAll(/[\p{L}\p{N}\p{Cf}]+(?:[.*_\-][\p{L}\p{N}\p{Cf}]+)*/gu)) {
    for (const word of new Set([compound, ...compound.split(/[.*_\-]/u)])) {
      const normalized = word
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[\p{Cf}.*_\-]/gu, '');
      const english = normalized.replace(/0/g, 'o').replace(/1/g, 'i').replace(/5/g, 's');
      if (englishProfanity.some((pattern) => pattern.test(english))) return word;
      const cyrillic = normalized
        .replace(/ё/g, 'е')
        .replace(/[abceikmoptxy03]/g, (c) => lookalikes[c]);
      if (cyrillicProfanity.some((pattern) => pattern.test(cyrillic))) return word;
    }
  }
}

export function checkSubmissionText(fields: Pick<DraftFields, 'title' | 'description'>) {
  for (const path of ['title', 'description'] as const) {
    const word = bannedWord(fields[path] ?? '');
    if (word)
      throw new DraftError(400, 'LISTING_PROFANITY', 'Замените нецензурное слово.', [
        { path, message: word },
      ]);
  }
}
