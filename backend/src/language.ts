import type { FastifyRequest, FastifyReply } from 'fastify';

export function contentLanguage(request: FastifyRequest, reply: FastifyReply): 'uk' | 'ru' {
  const ranges = (request.headers['accept-language'] ?? '').split(',').map((entry) => {
    const [tag, quality] = entry.trim().toLowerCase().split(';');
    return {
      language: tag.split('-')[0],
      weight: quality ? Number(quality.trim().replace(/^q=/, '')) : 1,
    };
  });
  const first = ranges
    .filter(
      ({ language, weight }) =>
        (language === 'uk' || language === 'ru') && weight > 0 && weight <= 1,
    )
    .sort((a, b) => b.weight - a.weight)[0];
  const language = first?.language === 'ru' ? 'ru' : 'uk';
  const vary = reply.getHeader('vary');
  reply.header('Vary', vary ? String(vary) + ', Accept-Language' : 'Accept-Language');
  reply.header('Content-Language', language);
  return language;
}

export function translated(language: 'uk' | 'ru', original: string, ukrainian: string | null) {
  return language === 'uk' && ukrainian ? ukrainian : original;
}
