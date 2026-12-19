// 사업자등록번호 10자리 검증번호 확인 (가중치 1,3,7,1,3,7,1,3,5)
const WEIGHTS = [1, 3, 7, 1, 3, 7, 1, 3, 5];

export const normalizeBizNo = (raw: string): string => raw.replace(/\D/g, '');

export const formatBizNo = (raw: string): string => {
  const d = normalizeBizNo(raw);
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : raw;
};

export function isValidBizNo(raw: string): boolean {
  const d = normalizeBizNo(raw);
  if (d.length !== 10) return false;
  const n = [...d].map(Number);
  let sum = WEIGHTS.reduce((acc, w, i) => acc + n[i] * w, 0);
  sum += Math.floor((n[8] * 5) / 10);
  return (10 - (sum % 10)) % 10 === n[9];
}
