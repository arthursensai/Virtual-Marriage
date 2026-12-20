'use client';
import { Circle, X } from 'lucide-react';
import { sideOf, type Mark, type MiniGameRow, type TttState } from '@/lib/miniGames/types';
import { LeaveButton, RematchBar } from './GameShared';

interface Props {
  game: MiniGameRow;
  state: TttState;
  myPid: string;
  names: Record<string, string>;
  busy: boolean;
  /** مشاهد: يرى اللوحة فقط ولا يستطيع أي إجراء */
  watching: boolean;
  onMove: (cell: number) => void;
  onRematch: () => void;
  onLeave: () => void;
}

const MARK_NAME: Record<Mark, string> = { X: 'إكس', O: 'أو' };

function MarkIcon({ mark, size }: { mark: Mark; size: number }) {
  return mark === 'X' ? <X size={size} strokeWidth={2.4} aria-hidden="true" /> : <Circle size={size} strokeWidth={2.4} aria-hidden="true" />;
}

export default function TicTacToeBoard({ game, state, myPid, names, busy, watching, onMove, onRematch, onLeave }: Props) {
  const mySide = watching ? null : sideOf(game, myPid);
  const myMark: Mark | null = mySide === 'p1' ? 'X' : mySide === 'p2' ? 'O' : null;
  const nameOf = (m: Mark) => names[m === 'X' ? game.p1 : game.p2] || '…';
  const oppMark: Mark | null = myMark ? (myMark === 'X' ? 'O' : 'X') : null;
  const oppName = oppMark ? nameOf(oppMark) : '…';
  const active = game.status === 'active';
  const finished = game.status === 'finished';
  const myTurn = !!myMark && active && state.turn === myMark;

  let status = '';
  let tone = '';
  if (active) {
    if (myTurn) {
      status = 'دورك الآن';
      tone = 'on';
    } else if (myMark) status = `بانتظار ${oppName}…`;
    else status = state.turn ? `دور ${nameOf(state.turn)}` : '';
  } else if (finished) {
    if (state.winner === 'draw') status = 'تعادل';
    else if (state.winner && state.winner === myMark) {
      status = 'فزت بالمباراة!';
      tone = 'on';
    } else if (state.winner) status = myMark ? `فاز ${oppName}` : `فاز ${nameOf(state.winner)}`;
  }

  const iVoted = mySide === 'p1' ? game.p1_rematch : game.p2_rematch;
  const oppVoted = mySide === 'p1' ? game.p2_rematch : game.p1_rematch;
  const lineSet = new Set(state.line ?? []);

  return (
    <section className="mg-game" aria-label="إكس أو">
      <div className="mg-versus">
        {(['X', 'O'] as Mark[]).map((m) => (
          <div key={m} className={'mg-seat' + (active && state.turn === m ? ' turn' : '') + (m === myMark ? ' me' : '')}>
            <span className={'mg-mark ' + m}>
              <MarkIcon mark={m} size={18} />
            </span>
            <span className="mg-seat-name" dir="auto">
              {nameOf(m)}
              {m === myMark && <em> (أنت)</em>}
            </span>
          </div>
        ))}
      </div>

      <p className={'mg-status ' + tone} role="status" aria-live="polite">
        {status}
      </p>

      <div className="mg-board" dir="ltr" role="group" aria-label="لوحة إكس أو">
        {state.board.map((cell, i) => {
          const playable = myTurn && cell === '' && !busy;
          const label = `الخانة ${i + 1}: ${cell ? MARK_NAME[cell] : 'فارغة'}`;
          return (
            <button
              key={i}
              type="button"
              className={'mg-cell' + (cell ? ` ${cell}` : '') + (playable ? ' can' : '') + (lineSet.has(i) ? ' win' : '')}
              disabled={!playable}
              aria-label={label}
              onClick={() => onMove(i)}
            >
              {cell && <MarkIcon mark={cell} size={34} />}
            </button>
          );
        })}
      </div>

      {watching ? (
        <div className="mg-actions">
          <button type="button" className="mg-btn ghost" onClick={onLeave}>
            رجوع للقائمة
          </button>
        </div>
      ) : finished ? (
        <RematchBar
          oppName={oppName}
          iVoted={iVoted}
          oppVoted={oppVoted}
          oppLeft={game.ended_by !== null}
          busy={busy}
          playLabel="إعادة المباراة"
          onRematch={onRematch}
          onBack={onLeave}
        />
      ) : (
        <div className="mg-actions">
          <LeaveButton label="إنهاء المباراة" confirmLabel="تأكيد الإنهاء" disabled={busy} onConfirm={onLeave} />
        </div>
      )}
    </section>
  );
}
