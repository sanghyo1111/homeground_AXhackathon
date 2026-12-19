// 홈에서 고른 사진을 등록 화면으로 넘긴다
let pendingFile: File | null = null;

export function startFlow(file: File | null) { pendingFile = file; }
export const takeFile = () => { const f = pendingFile; pendingFile = null; return f; };

// 일괄 업로드에서 고른 영수증(이미 읽은 값)을 등록 화면으로 넘긴다
export interface Prefill { imageFile: string; imageHash: string; fields: Record<string, unknown>; bulkId: string }
let pendingPrefill: Prefill | null = null;
export function startPrefilled(p: Prefill) { pendingPrefill = p; pendingFile = null; }
export const takePrefill = () => { const p = pendingPrefill; pendingPrefill = null; return p; };
