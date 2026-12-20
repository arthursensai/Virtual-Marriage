'use client';
import { useState } from 'react';
import { LogOut, LoaderCircle, RotateCcw } from 'lucide-react';

/** زر إنهاء بخطوتين لتجنّب مغادرة المباراة بالخطأ */
export function LeaveButton({ label, confirmLabel, disabled, onConfirm }: { label: string; confirmLabel: string; disabled?: boolean; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  if (!armed) {
    return (
      <button type="button" className="mg-btn ghost" disabled={disabled} onClick={() => setArmed(true)}>
        <LogOut size={16} aria-hidden="true" />
        {label}
      </button>
    );
  }
  return (
    <span className="mg-confirm" role="group" aria-label={confirmLabel}>
      <button type="button" className="mg-btn danger" disabled={disabled} onClick={onConfirm}>
        {confirmLabel}
      </button>
      <button type="button" className="mg-btn ghost" onClick={() => setArmed(false)}>
        تراجع
      </button>
    </span>
  );
}

/** منطقة إعادة المباراة بعد انتهائها: موافقة الطرفين مطلوبة (يحسمها الخادم) */
export function RematchBar({
  oppName,
  iVoted,
  oppVoted,
  oppLeft,
  busy,
  playLabel,
  onRematch,
  onBack,
}: {
  oppName: string;
  iVoted: boolean;
  oppVoted: boolean;
  oppLeft: boolean;
  busy: boolean;
  playLabel: string;
  onRematch: () => void;
  onBack: () => void;
}) {
  return (
    <div className="mg-rematch">
      {oppLeft ? (
        <p className="mg-note" role="status">
          غادر {oppName} الطاولة، ولا يمكن إعادة المباراة.
        </p>
      ) : iVoted ? (
        <p className="mg-note" role="status">
          <LoaderCircle size={16} className="mg-spin" aria-hidden="true" /> بانتظار موافقة {oppName}…
        </p>
      ) : oppVoted ? (
        <p className="mg-note on" role="status">
          {oppName} يريد إعادة المباراة.
        </p>
      ) : null}
      <div className="mg-actions">
        {!oppLeft && (
          <button type="button" className="mg-btn" disabled={busy || iVoted} onClick={onRematch}>
            <RotateCcw size={16} aria-hidden="true" />
            {oppVoted ? 'قبول' : playLabel}
          </button>
        )}
        <button type="button" className="mg-btn ghost" disabled={busy} onClick={onBack}>
          العودة للقائمة
        </button>
      </div>
    </div>
  );
}
