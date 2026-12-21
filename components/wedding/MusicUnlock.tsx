'use client';
import { Volume2 } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { musicManager } from '@/lib/music/musicManager';

/** زر ظاهر لكل الحضور عندما يمنع المتصفح الصوت أو يفشل تشغيله */
export default function MusicUnlock() {
  const snap = useSyncExternalStore(
    (cb) => (musicManager ? musicManager.subscribe(cb) : () => {}),
    () => (musicManager ? musicManager.getSnapshot() : null),
    () => null,
  );
  if (!snap?.track || !(snap.needsUserGesture || snap.errored)) return null;
  return (
    <button type="button" className="primary music-unlock" onClick={() => void musicManager.play()}>
      <Volume2 className="ic" size={18} aria-hidden="true" />
      {snap.errored ? 'تعذّر تشغيل الموسيقى، أعد المحاولة' : 'اضغط لتشغيل الموسيقى'}
    </button>
  );
}
