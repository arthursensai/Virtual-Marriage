'use client';
import { Gem } from 'lucide-react';

/** أزرار التحكم العائمة بالحفل (حاليًا: بدء الحفل للعريس). تُوسَّع لاحقًا مع الأحداث. */
export default function WeddingControls({ show, onStart }: { show: boolean; onStart: () => void }) {
  if (!show) return null;
  return (
    <div className="start-wrap">
      <button className="start-btn" onClick={onStart}>
        <Gem className="ic" size={18} strokeWidth={1.8} aria-hidden="true" />ابدأ الحفل
      </button>
    </div>
  );
}
