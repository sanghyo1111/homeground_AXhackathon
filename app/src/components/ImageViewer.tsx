import { useEffect, useState } from 'react';
import { Icon } from './Icon';

export function ImageViewer({ src }: { src: string }) {
  const [scale, setScale] = useState(1);
  const [rot, setRot] = useState(0);
  useEffect(() => { setScale(1); setRot(0); }, [src]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select')) return;
      if (e.key === '+' || e.key === '=') setScale((s) => Math.min(4, s + 0.25));
      if (e.key === '-') setScale((s) => Math.max(0.5, s - 0.25));
      if (e.key === '0') { setScale(1); setRot(0); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="viewer">
      <div className="viewer-tools">
        <button className="icon-btn" onClick={() => setScale((s) => Math.min(4, s + 0.25))} aria-label="확대"><Icon name="plus" /></button>
        <button className="icon-btn" onClick={() => setScale((s) => Math.max(0.5, s - 0.25))} aria-label="축소"><Icon name="minus" /></button>
        <button className="icon-btn" onClick={() => setRot((r) => (r + 90) % 360)} aria-label="회전"><Icon name="rotate" /></button>
        <button className="btn btn-secondary" onClick={() => { setScale(1); setRot(0); }}>맞춤</button>
        <span className="muted small num">{Math.round(scale * 100)}%</span>
      </div>
      <div className="viewer-stage">
        <img src={src} alt="영수증 원본" style={{ transform: `scale(${scale}) rotate(${rot}deg)` }} />
      </div>
    </div>
  );
}
