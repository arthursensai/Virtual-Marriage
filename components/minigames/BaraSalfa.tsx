'use client';
import { useEffect, useState } from 'react';
import { Check, Crown, Eye, EyeOff, LoaderCircle, LogOut, Play, Send, Trophy, VenetianMask, Vote, WifiOff } from 'lucide-react';
import type { SalfaApi, SalfaState } from '@/features/salfa/useSalfa';
import type { ChatRow } from '@/features/chat/useChat';

export interface SalfaChat {
  rows: ChatRow[];
  send: (text: string) => Promise<string | null>;
}

const REASON: Record<NonNullable<SalfaState['result']>['reason'], string> = {
  escaped: 'لم يكشفه التصويت، ففاز.',
  guessed: 'انكشف، لكنه خمّن الكلمة ففاز.',
  missed: 'انكشف ولم يخمّن الكلمة. الفوز للمجموعة.',
  forfeit: 'لم يقدّم تخمينًا. الفوز للمجموعة.',
  outsider_left: 'غادر اللي برا السالفة، فأُلغيت الجولة.',
  not_enough: 'بقي أقل من ثلاثة لاعبين، فأُلغيت الجولة.',
};

/** ثوانٍ منذ بدء المرحلة، انطلاقًا من عمرها في الخادم */
function usePhaseAge(s: SalfaState | null) {
  const [age, setAge] = useState(0);
  useEffect(() => {
    if (!s) return;
    const start = Date.now() - s.age * 1000;
    const tick = () => setAge(Math.floor((Date.now() - start) / 1000));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [s]);
  return age;
}

export default function BaraSalfa({ salfa, chat, myPid, names }: { salfa: SalfaApi; chat: SalfaChat; myPid: string; names: Record<string, string> }) {
  const { state: s, busy, act } = salfa;
  const [show, setShow] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [chatErr, setChatErr] = useState<string | null>(null);
  const age = usePhaseAge(s);

  useEffect(() => {
    setShow(false);
    setPick(null);
  }, [s?.round, s?.phase]);

  if (!salfa.available) return <p className="mg-note">لعبة برا السالفة لم تُفعَّل بعد. شغّل ملف <code>006_bara_salfa.sql</code> في Supabase.</p>;
  if (!s) {
    return (
      <>
        <p className="mg-note" role="status">
          <LoaderCircle size={16} className="mg-spin" aria-hidden="true" />
          {salfa.error ?? 'جارٍ تحميل اللعبة…'}
        </p>
        {salfa.error && <button type="button" className="mg-btn" onClick={() => void salfa.reload()}>أعد المحاولة</button>}
      </>
    );
  }

  const name = (pid: string | null) => s.players.find((p) => p.pid === pid)?.name || (pid && names[pid]) || 'لاعب';
  const host = s.host === myPid;
  const inRound = s.players.filter((p) => p.inRound);
  const between = s.phase === 'lobby' || s.phase === 'result';
  const r = s.result;

  const send = async () => {
    const value = text;
    const e = await chat.send(value);
    setChatErr(e);
    if (!e) setText('');
  };

  return (
    <div className="salfa" dir="rtl">
      {salfa.connection !== 'live' && (
        <p className="mg-warn" role="status">
          <WifiOff size={16} aria-hidden="true" />
          {salfa.connection === 'connecting' ? 'جارٍ الاتصال…' : 'انقطع التحديث الفوري، نحاول إعادة الاتصال.'}
        </p>
      )}

      {s.phase === 'result' && r && (
        <section className="salfa-card" role="status">
          <Trophy size={26} aria-hidden="true" />
          <h3>{r.winner === 'group' ? 'فازت المجموعة' : r.winner === 'outsider' ? 'فاز اللي برا السالفة' : 'أُلغيت الجولة'}</h3>
          <p>اللي برا السالفة: <b dir="auto">{name(r.outsider)}</b></p>
          <p>الكلمة: <b>{r.word}</b>{r.guess && <> — تخمينه: <b>{r.guess}</b></>}</p>
          <p>{REASON[r.reason]}</p>
          {Object.keys(r.tally).length > 0 && (
            <small>الأصوات: {Object.entries(r.tally).map(([pid, n]) => `${name(pid)} (${n})`).join('، ')}</small>
          )}
        </section>
      )}

      {s.inRound && (
        <section className={'salfa-card' + (s.outsider && show ? ' out' : '')}>
          <small>الفئة: {s.category}</small>
          {show ? (
            s.outsider ? (
              <>
                <VenetianMask size={30} aria-hidden="true" />
                <h3>أنت برا السالفة</h3>
                <p>لا تنكشف، وحاول معرفة الكلمة من كلام الآخرين.</p>
              </>
            ) : (
              <>
                <h3>{s.word}</h3>
                <p>لمّح إليها دون أن تقولها.</p>
              </>
            )
          ) : (
            <p>أبعد الشاشة عن غيرك ثم اكشف بطاقتك.</p>
          )}
          <button type="button" className="mg-btn small ghost" aria-pressed={show} onClick={() => setShow(!show)}>
            {show ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
            {show ? 'أخفِ البطاقة' : 'اكشف بطاقتي'}
          </button>
        </section>
      )}

      {!s.inRound && !between && <p className="mg-note">الجولة جارية. {s.joined ? 'ستلعب في الجولة القادمة.' : 'انضم لتلعب في الجولة القادمة.'}</p>}
      {s.phase === 'lobby' && <p className="mg-note">الجميع يعرف الكلمة إلا واحدًا. اسألوا ولمّحوا ثم صوّتوا على من هو برا السالفة. تحتاج اللعبة ثلاثة لاعبين على الأقل.</p>}

      {s.phase === 'play' && (
        <section className="mg-card" role="status">
          <p className="mg-card-text">
            <span>
              {s.turn === myPid ? <>دورك: اسأل <b dir="auto">{name(s.target)}</b> سؤالًا عن الكلمة.</>
                : s.target === myPid ? <><b dir="auto">{name(s.turn)}</b> يسألك. أجب بتلميح.</>
                : <><b dir="auto">{name(s.turn)}</b> يسأل <b dir="auto">{name(s.target)}</b>.</>}
            </span>
          </p>
          <div className="mg-actions">
            {s.inRound && (host || s.turn === myPid || s.target === myPid) && (
              <button type="button" className="mg-btn" disabled={busy} onClick={() => void act('next', String(s.turnNo))}>
                <Check size={15} aria-hidden="true" />تمّت الإجابة
              </button>
            )}
            {host && (
              <button type="button" className="mg-btn ghost" disabled={busy || s.turnNo < inRound.length} onClick={() => void act('open_vote')}>
                <Vote size={15} aria-hidden="true" />
                {s.turnNo < inRound.length ? `التصويت بعد ${inRound.length - s.turnNo} سؤال` : 'ابدأ التصويت'}
              </button>
            )}
          </div>
        </section>
      )}

      {s.phase === 'vote' && (
        <p className="mg-note on" role="status">
          {!s.inRound ? 'اللاعبون يصوّتون الآن.' : s.myVote ? `صوّتّ على ${name(s.myVote)}. بانتظار الباقين.` : 'من برا السالفة؟ لك صوت واحد لا يتغيّر.'}
        </p>
      )}

      {s.phase === 'guess' && (
        <section className="mg-card">
          <p className="mg-card-text">
            <span>انكشف <b dir="auto">{name(s.accused)}</b>. {s.outsider ? 'فرصتك الأخيرة: ما الكلمة؟' : 'لديه فرصة أخيرة لتخمين الكلمة.'}</span>
          </p>
          {s.outsider && (
            <>
              <div className="salfa-grid">
                {s.options?.map((o) => (
                  <button key={o} type="button" className={'mg-btn ghost' + (pick === o ? ' on' : '')} aria-pressed={pick === o} onClick={() => setPick(o)}>{o}</button>
                ))}
              </div>
              <button type="button" className="mg-btn" disabled={busy || !pick} onClick={() => pick && void act('guess', pick)}>أكّد التخمين</button>
            </>
          )}
          {host && !s.outsider && (
            <button type="button" className="mg-btn ghost" disabled={busy || age < 60} onClick={() => void act('skip_guess')}>
              {age < 60 ? `يمكن التخطّي بعد ${60 - age} ثانية` : 'تخطَّ التخمين'}
            </button>
          )}
        </section>
      )}

      <h3 className="mg-h">اللاعبون ({s.players.length})</h3>
      <ul className="mg-roster">
        {s.players.map((p) => (
          <li key={p.pid} className="mg-player">
            <span className="mg-pname" dir="auto">
              {p.name || names[p.pid] || 'لاعب'}
              {p.pid === myPid && <em>أنت</em>}
              {!between && !p.inRound && <em>متفرّج</em>}
            </span>
            {p.pid === s.host && <Crown size={15} aria-label="منظّم الجولة" />}
            {s.phase === 'vote' && p.voted && <Check size={15} aria-label="صوّت" />}
            {s.phase === 'vote' && s.inRound && p.inRound && !s.myVote && p.pid !== myPid && (
              <button type="button" className="mg-btn small" disabled={busy} onClick={() => setPick(p.pid)} aria-pressed={pick === p.pid}>
                {pick === p.pid ? 'محدّد' : 'اختر'}
              </button>
            )}
          </li>
        ))}
      </ul>

      {s.phase === 'vote' && s.inRound && !s.myVote && (
        <button type="button" className="mg-btn" disabled={busy || !inRound.some((p) => p.pid === pick)} onClick={() => pick && void act('vote', pick)}>
          {pick ? `صوّت على ${name(pick)}` : 'اختر لاعبًا للتصويت'}
        </button>
      )}
      {s.phase === 'vote' && host && (
        <button type="button" className="mg-btn ghost" disabled={busy || age < 60} onClick={() => void act('close_vote')}>
          {age < 60 ? `يمكن إغلاق التصويت بعد ${60 - age} ثانية` : 'أغلق التصويت'}
        </button>
      )}

      {!s.joined ? (
        <button type="button" className="mg-btn" disabled={busy} onClick={() => void act('join')}>انضم إلى اللعبة</button>
      ) : (
        <div className="mg-actions">
          {between && host && (
            <button type="button" className="mg-btn" disabled={busy || s.players.length < 3} onClick={() => void act('start')}>
              <Play size={15} aria-hidden="true" />{s.phase === 'result' ? 'جولة جديدة' : 'ابدأ اللعبة'}
            </button>
          )}
          <button type="button" className="mg-btn ghost" disabled={busy} onClick={() => void act('leave')}>
            <LogOut size={15} aria-hidden="true" />غادر اللعبة
          </button>
        </div>
      )}
      {between && s.joined && !host && <p className="mg-note">بانتظار {name(s.host)} لبدء الجولة.</p>}
      {salfa.error && <p className="mg-err" role="alert">{salfa.error}</p>}

      {s.joined && (
        <>
          <h3 className="mg-h">النقاش (دردشة الحفل، يراها كل الحاضرين)</h3>
          <ul className="salfa-chat" aria-live="polite">
            {chat.rows.slice(-6).map((m) => (
              <li key={m.id}><b dir="auto">{names[m.participant_id] || name(m.participant_id)}</b> <span dir="auto">{m.content}</span></li>
            ))}
          </ul>
          <div className="salfa-send">
            <input value={text} maxLength={300} aria-label="رسالة" placeholder="اكتب سؤالًا أو تلميحًا" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && void send()} />
            <button type="button" className="mg-btn small" aria-label="إرسال" onClick={() => void send()}><Send size={15} aria-hidden="true" /></button>
          </div>
          {chatErr && <p className="mg-err" role="alert">{chatErr}</p>}
        </>
      )}
    </div>
  );
}
