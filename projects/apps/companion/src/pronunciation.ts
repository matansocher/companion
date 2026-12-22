const segmenter = new Intl.Segmenter('en', { granularity: 'word' });
const monthName = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' });
const ordinal = new Intl.PluralRules('en-US', { type: 'ordinal' });
const endings: Record<string, string> = { one: 'st', two: 'nd', few: 'rd' };
const currencies: Record<string, string> = { $: 'dollar', '£': 'pound', '€': 'euro' };
const urlSymbols: Record<string, string> = {
  '.': 'dot',
  '/': 'slash',
  '-': 'dash',
  _: 'underscore',
  '?': 'question mark',
  '&': 'and',
  '=': 'equals',
  '#': 'hash',
  ':': 'colon',
  '%': 'percent',
  '+': 'plus',
  '@': 'at',
};

function date(value: string) {
  const [first, second, third] = value.split(/[-/]/).map(Number);
  const [year, month, day] = value.includes('-') ? [first, second, third] : [third, first, second];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return;
  const spokenYear = year >= 2010 && year < 2100 ? `20 ${year % 100}` : year;
  return `${monthName.format(parsed)} ${day}${endings[ordinal.select(day)] ?? 'th'} ${spokenYear}`;
}

// eSpeak reads cardinals and ordinals natively. Keep decimal digits separate, including trailing zeros.
function number(value: string) {
  const sign = value.startsWith('-') ? 'minus ' : '';
  const amount = value.replace(/^-/, '').replaceAll(',', '');
  const unit = currencies[amount[0]];
  const [whole, fraction] = amount.replace(/^[$£€]|%$/g, '').split('.');
  if (unit && (!fraction || fraction.length <= 2)) {
    const cents = Number(fraction?.padEnd(2, '0') ?? 0);
    let minor = cents === 1 ? 'cent' : 'cents';
    if (unit === 'pound') minor = cents === 1 ? 'penny' : 'pence';
    const major = `${whole} ${unit}${Number(whole) === 1 ? '' : 's'}`;
    if (!cents) return sign + major;
    return `${sign}${Number(whole) ? `${major} and ` : ''}${cents} ${minor}`;
  }
  const integer = /^0\d/.test(whole) ? [...whole].join(' ') : whole;
  const decimal = fraction ? ` point ${[...fraction].join(' ')}` : '';
  let suffix = amount.endsWith('%') ? ' percent' : '';
  if (unit) suffix = ` ${unit}s`;
  return sign + integer + decimal + suffix;
}

const url = /(?:https?:\/\/|www\.)[^\s<>"“”]+|(?:\w[\w-]{0,62}\.)+(?:com|org|net|edu|gov|io|dev|ai|co)\b(?:[/?#][^\s<>"“”]*)?/i;
const calendar = /(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})\b/;
const numeric = /-?[$£€]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?![\p{L}\p{N}_])%?/u;
const specials = new RegExp(`(?<![\\p{L}\\p{N}_])(?:(${url.source})|(${calendar.source})|${numeric.source})`, 'giu');

type Part = { spoken: string; charIndex: number; length: number; isWord: boolean };

export function pronunciation(text: string) {
  const parts: Part[] = [];
  let offset = 0;
  function ordinary(end: number) {
    for (const { segment, index, isWordLike } of segmenter.segment(text.slice(offset, end))) {
      let spoken = segment;
      if (!isWordLike) spoken = segment.replace(/[—–]/g, ',').replace(/…/g, '...').replace(/\s+/g, ' ');
      else if (/^(AI|API|CPU|GPU|UI|UX|URL|URI|HTML|CSS|HTTP|HTTPS|SQL|PDF|USB|CEO|CFO|CTO|USA|US|UK|EU|UN|FBI|CIA|BBC|[B-DF-HJ-NP-TV-Z]{2,5})$/.test(segment)) spoken = [...segment].join('.');
      parts.push({ spoken, charIndex: offset + index, length: segment.length, isWord: !!isWordLike });
    }
  }
  for (const match of text.matchAll(specials)) {
    const index = match.index;
    let source = match[0];
    let spoken;
    if (match[1]) {
      source = source.replace(/[.,;:!?)\]}'’]+$/, '');
      spoken = source
        .replace(/^https?:\/\//i, '')
        .replace(/[./_?&=#:%+@-]/g, (c) => ` ${urlSymbols[c]} `)
        .replace(/\s+/g, ' ')
        .trim();
    } else if (match[2]) spoken = date(source);
    else spoken = number(source);
    if (!spoken) continue;
    ordinary(index);
    parts.push({ spoken, charIndex: index, length: source.length, isWord: true });
    offset = index + source.length;
  }
  ordinary(text.length);
  return parts;
}
