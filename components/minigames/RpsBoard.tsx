'use client';
import { useEffect, useState } from 'react';
import { Hand, Lock, Mountain, Scissors } from 'lucide-react';
import { CHOICE_LABEL, otherSide, sideOf, type MiniGameRow, type RpsChoice, type RpsState, type Side } from '@/lib/miniGames/types';
import { LeaveButton, RematchBar } from './GameShared';

interface Props {
  game: MiniGameRow;
  state: RpsState;
  myPid: string;
  names: Record<string, string>;
  busy: boolean;
  /** مشاهد: يرى النتائج المعلنة فقط (لا يرى أي اختيار قبل الكشف، ولا يستطيع الاختيار) */
  watching: boolean;
  onSubmit: (round: number, choice: RpsChoice) => Promise<string | null>;
  loadMyChoice: (gameId: string) => Promise<RpsChoice | null>;
  onRematch: () => void;
  onLeave: () => void;
}

const CHOICES: RpsChoice[] = ['rock', 'paper', 'scissors'];

function ChoiceIcon({ choice, size }: { choice: RpsChoice; size: number }) {
  if (choice === 'rock') return <Mountain size={size} strokeWidth={1.8} aria-hidden="true" />;
  if (choice === 'paper') return <Hand size={size} strokeWidth={1.8} aria-hidden="true" />;
  return <Scissors size={size} strokeWidth={1.8} aria-hidden="true" />;
}

export default function RpsBoard({ game, state, myPid, names, busy, watching, onSubmit, loadMyChoice, onRematch, onLeave }: Props) {
  const mySide: Side | null = watching ? null : sideOf(game, myPid);
  const viewSide: Side = mySide ?? 'p1';
  const oppSide = otherSide(viewSide);
  const nameOf = (s: Side) => names[s === 'p1' ? game.p1 : game.p2] || '…';
  const viewName = mySide ? 'أنت' : nameOf('p1');
  const oppName = nameOf(oppSide);
  const active = game.status === 'active';
  const finished = game.status === 'finished';
  const lockedMine = mySide ? state.locked[mySide] : false;
  const lockedOpp = state.locked[oppSide];

  /* اختياري أنا فقط: يُحفظ محليًا عند الإرسال، ويُستعاد من الخادم إن أُعيد تحميل الصفحة. اختيار الخصم لا يصل أبدًا قبل الكشف. */
  const roundKey = `${game.id}:${state.round}`;
  const [picked, setPicked] = useState<{ key: string; choice: RpsChoice } | null>(null);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (!lockedMine || picked?.key === roundKey) return;
    let dead = false;
    void loadMyChoice(game.id).then((c) => {
      if (!dead && c) setPicked({ key: roundKey, choice: c });
    });
    return () => {
      dead = true;
    };
  }, [lockedMine, picked?.key, roundKey, game.id, loadMyChoice]);

  const choose = async (c: RpsChoice) => {
    if (sending || busy || lockedMine || !active || !mySide) return;
    setSending(true);
    const err = await onSubmit(state.round, c);
    setSending(false);
    if (!err) setPicked({ key: roundKey, choice: c });
  };

  const myPick = picked?.key === roundKey ? picked.choice : null;
  const last = state.last;

  let status = '';
  let tone = '';
  if (finished) {
    if (state.winner && mySide && state.winner === mySide) {
      status = 'فزت بالمباراة!';
      tone = 'on';
    } else if (state.winner) status = mySide ? `فاز ${oppName} بالمباراة` : `فاز ${nameOf(state.winner)} بالمباراة`;
  } else if (active) {
    if (!mySide) status = 'اللاعبان يختاران الآن…';
    else if (lockedMine) status = `${myPick ? `اخترت ${CHOICE_LABEL[myPick]}. ` : 'تم اختيارك. '}بانتظار ${oppName}…`;
    else status = lockedOpp ? `${oppName} اختار. دورك الآن!` : 'اختر حجرًا أو ورقة أو مقصًا';
    if (mySide && !lockedMine) tone = 'on';
  }

  const resultText = (() => {
    if (!last) return '';
    if (last.result === 'draw') return 'تعادل';
    if (mySide) return last.result === mySide ? 'ربحت الجولة' : 'خسرت الجولة';
    return `فاز ${nameOf(last.result)}`;
  })();
  const resultTone = last && mySide && last.result === mySide ? 'win' : last && mySide && last.result !== 'draw' ? 'lose' : '';

  const iVoted = mySide === 'p1' ? game.p1_rematch : game.p2_rematch;
  const oppVoted = mySide === 'p1' ? game.p2_rematch : game.p1_rematch;
  const shownRound = finished && last ? last.round : state.round;

  return (
    <section className="mg-game" aria-label="حجر ورقة مقص">
      <div className="mg-score" role="group" aria-label="النتيجة">
        <div>
          <b>{state.score[viewSide]}</b>
          <span dir="auto">{viewName === 'أنت' ? 'فوزك' : viewName}</span>
        </div>
        <div className="mid">
          <b>{state.score.draws}</b>
          <span>تعادل</span>
        </div>
        <div>
          <b>{state.score[oppSide]}</b>
          <span dir="auto">{mySide ? `فوز ${oppName}` : oppName}</span>
        </div>
      </div>
      <p className="mg-round">
        الجولة {shownRound} · أول من يصل إلى {state.target} انتصارات
      </p>

      <p className={'mg-status ' + tone} role="status" aria-live="polite">
        {status}
      </p>

      {last && (
        <div className={'mg-reveal ' + resultTone} key={last.round} aria-label={`نتيجة الجولة ${last.round}`}>
          <div className="mg-tile">
            <ChoiceIcon choice={last[viewSide]} size={34} />
            <span>{CHOICE_LABEL[last[viewSide]]}</span>
            <small dir="auto">{mySide ? 'أنت' : nameOf('p1')}</small>
          </div>
          <span className="mg-vs">ضد</span>
          <div className="mg-tile">
            <ChoiceIcon choice={last[oppSide]} size={34} />
            <span>{CHOICE_LABEL[last[oppSide]]}</span>
            <small dir="auto">{oppName}</small>
          </div>
          <p className="mg-result">
            الجولة {last.round}: {resultText}
          </p>
        </div>
      )}

      {active && mySide && (
        <>
          <div className="mg-picks" role="group" aria-label="اختر">
            {CHOICES.map((c) => (
              <button
                key={c}
                type="button"
                className={'mg-pick' + (myPick === c ? ' chosen' : '')}
                disabled={lockedMine || busy || sending}
                aria-pressed={myPick === c}
                onClick={() => void choose(c)}
              >
                <ChoiceIcon choice={c} size={30} />
                <span>{CHOICE_LABEL[c]}</span>
              </button>
            ))}
          </div>
          <p className="mg-hidden-note">
            <Lock size={14} aria-hidden="true" />
            {lockedOpp && !lockedMine ? `${oppName} اختار، واختياره مخفي حتى تختار.` : 'اختيارك مخفي عن الخصم حتى يختار الاثنان.'}
          </p>
        </>
      )}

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
          playLabel="العب مرة أخرى"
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
