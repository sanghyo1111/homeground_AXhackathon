// 홈에서 고른 사진을 등록 화면으로 넘긴다
let pendingFile: File | null = null;

export function startFlow(file: File | null) { pendingFile = file; }
export const takeFile = () => { const f = pendingFile; pendingFile = null; return f; };
