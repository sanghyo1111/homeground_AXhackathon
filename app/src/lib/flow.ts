// 촬영 버튼부터 제출까지 걸린 시간과 탭 수를 잰다 (시연 때 처리 속도 근거)
let pendingFile: File | null = null;
let startedAt = 0;
let taps = 0;
const onTap = (e: MouseEvent) => { if (e.isTrusted && e.detail > 0) taps += 1; };

/** 촬영/앨범 버튼을 누른 순간 */
export function markStart() {
  startedAt = performance.now();
  taps = 1;
  document.removeEventListener('click', onTap, true);
  document.addEventListener('click', onTap, true);
}
export function startFlow(file: File | null) {
  pendingFile = file;
  if (!startedAt) markStart();
}
export const takeFile = () => { const f = pendingFile; pendingFile = null; return f; };
export function finishFlow() {
  document.removeEventListener('click', onTap, true);
  const out = { elapsedMs: startedAt ? Math.round(performance.now() - startedAt) : undefined, tapCount: startedAt ? taps : undefined };
  startedAt = 0;
  return out;
}
