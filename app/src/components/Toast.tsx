import { useEffect, useState } from 'react';

let push: (msg: string, tone?: 'info' | 'danger') => void = () => {};
export const toast = (msg: string, tone: 'info' | 'danger' = 'info') => push(msg, tone);

export function ToastHost() {
  const [items, setItems] = useState<{ id: number; msg: string; tone: string }[]>([]);
  useEffect(() => {
    push = (msg, tone = 'info') => {
      const id = Date.now() + Math.random();
      setItems((xs) => [...xs, { id, msg, tone }]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 3200);
    };
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => <div key={t.id} className={`toast ${t.tone}`}>{t.msg}</div>)}
    </div>
  );
}
