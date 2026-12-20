'use client';
import { Check, Swords, X } from 'lucide-react';
import { GAME_LABEL, type MiniGameRow } from '@/lib/miniGames/types';

interface CardProps {
  game: MiniGameRow;
  fromName: string;
  busy: boolean;
  onRespond: (gameId: string, accept: boolean) => void;
}

/** بطاقة تحدٍّ واردة (تُستعمل داخل لوحة الألعاب وفي الإشعار العائم) */
export function InviteCard({ game, fromName, busy, onRespond }: CardProps) {
  return (
    <div className="mg-card invite" role="group" aria-label={`تحدٍّ من ${fromName}`}>
      <p className="mg-card-text">
        <Swords size={18} aria-hidden="true" />
        <span>
          <b dir="auto">{fromName}</b> يتحدّاك في {GAME_LABEL[game.kind]}
        </span>
      </p>
      <div className="mg-actions">
        <button type="button" className="mg-btn" disabled={busy} onClick={() => onRespond(game.id, true)}>
          <Check size={16} aria-hidden="true" />
          قبول
        </button>
        <button type="button" className="mg-btn ghost" disabled={busy} onClick={() => onRespond(game.id, false)}>
          <X size={16} aria-hidden="true" />
          رفض
        </button>
      </div>
    </div>
  );
}

interface ToastProps {
  invites: MiniGameRow[];
  names: Record<string, string>;
  busy: boolean;
  onRespond: (gameId: string, accept: boolean) => Promise<string | null>;
}

/** إشعار عائم بالتحدّي حين تكون لوحة الألعاب مغلقة؛ لا يقاطع المشهد ولا يحجب الحركة */
export default function MiniGameInvite({ invites, names, busy, onRespond }: ToastProps) {
  const g = invites[0];
  if (!g) return null;
  return (
    <div className="mg-toast" role="alert" aria-live="assertive">
      <InviteCard game={g} fromName={names[g.p1] || 'لاعب'} busy={busy} onRespond={(id, ok) => void onRespond(id, ok)} />
      {invites.length > 1 && <p className="mg-more">و{invites.length - 1} تحدّيات أخرى بانتظارك</p>}
    </div>
  );
}
