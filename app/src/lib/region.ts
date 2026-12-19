// 주소에서 시 단위 지역 추출: 특별·광역시는 시 이름, 도 아래는 첫 번째 시(없으면 군)
const METROS: [RegExp, string][] = [
  [/^서울/, '서울특별시'], [/^부산/, '부산광역시'], [/^대구/, '대구광역시'], [/^인천/, '인천광역시'],
  [/^광주(광역시|\s|$)/, '광주광역시'], [/^대전/, '대전광역시'], [/^울산/, '울산광역시'], [/^세종/, '세종특별자치시'],
];

export function extractRegion(address: string | null | undefined): string | null {
  const a = (address ?? '').replace(/^\s*(\(\d{5}\)|\d{5})\s*/, '').trim();
  if (!a) return null;
  for (const [re, name] of METROS) if (re.test(a)) return name;
  const tokens = a.split(/\s+/);
  const city = tokens.find((t) => /^[가-힣]{1,6}시$/.test(t) && !/(특별|광역|자치)시$/.test(t));
  if (city) return city;
  return tokens.find((t) => /^[가-힣]{1,6}군$/.test(t)) ?? null;
}
