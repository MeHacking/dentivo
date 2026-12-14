// Search without diacritics or case: "Đorđević" is found by "djordjevic" and "dordevic".

const MAP: Record<string, string> = { č: 'c', ć: 'c', š: 's', ž: 'z', đ: 'dj' };

export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/[čćšžđ]/g, (ch) => MAP[ch])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/** Searchable text with both spellings of đ ("dj" and "d"). */
export function searchText(parts: string[]): string {
  const folded = fold(parts.join(' '));
  const lower = parts.join(' ').toLowerCase();
  return lower.includes('đ') ? `${folded} ${folded.replace(/dj/g, 'd')}` : folded;
}
