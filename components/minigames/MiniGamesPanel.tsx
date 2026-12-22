'use client';
import { useEffect, useRef, useState } from 'react';
import { Eye, Gamepad2, Grid3x3, Hand, LoaderCircle, Swords, WifiOff, X } from 'lucide-react';
import type { MiniGamesApi } from '@/features/minigames/useMiniGames';
import { GAME_LABEL, parseRps, parseTtt, type GameKind, type MiniGameRow } from '@/lib/miniGames/types';
import type { Role } from '@/lib/types';
import { InviteCard } from './MiniGameInvite';
import BaraSalfa, { type SalfaChat } from './BaraSalfa';
import type { SalfaApi } from '@/features/salfa/useSalfa';
import RpsBoard from './RpsBoard';
import TicTacToeBoard from './TicTacToeBoard';
import './minigames.css';

export interface LobbyPlayer {
  pid: string;
  name: string;
  role: Role;
  online: boolean;
}

interface Props {
  mg: MiniGamesApi;
  myPid: string;
  names: Record<string, string>;
  /** الضيوف الآخرون في الحفل (متصلون وغير متصلين) */
  lobby: LobbyPlayer[];
  onlinePids: Set<string>;
  roomOnline: boolean;
  onClose: () => void;
  salfa: SalfaApi;
  chat: SalfaChat;
}

const KINDS: { kind: GameKind; title: string; desc: string }[] = [
  { kind: 'ttt', title: GAME_LABEL.ttt, desc: 'لاعبان بالتناوب على لوحة ٣×٣' },
  { kind: 'rps', title: GAME_LABEL.rps, desc: 'اختيار سرّي، الأول إلى ٣ انتصارات' },
];

const ROLE_LABEL: Record<Role, string> = { groom: 'العريس', bride: 'العروس', guest: '' };

/** يرفع العلم بعد مدة ثابتة فقط، لتجنّب وميض "غير متصل" عند إعادة مزامنة الحضور */
function useDelayedFlag(value: boolean, ms: number) {
  const [flag, setFlag] = useState(false);
  useEffect(() => {
    if (!value) {
      setFlag(false);
      return;
    }
    const t = setTimeout(() => setFlag(true), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return flag;
}

export default function MiniGamesPanel({ mg, myPid, names, lobby, onlinePids, roomOnline, onClose, salfa, chat }: Props) {
  const [tab, setTab] = useState<'duel' | 'salfa'>(salfa.state?.joined ? 'salfa' : 'duel');
  const [kind, setKind] = useState<GameKind>('ttt');
  const [watchId, setWatchId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const focus = mg.focus;
  useEffect(() => {
    setErr(null);
  }, [focus?.id, focus?.status]);

  const watched = !focus && watchId ? mg.games[watchId] : undefined;
  const watching = !!watched && watched.p1 !== myPid && watched.p2 !== myPid && (watched.status === 'active' || watched.status === 'finished');
  const shown: MiniGameRow | null = focus && focus.status !== 'pending' ? focus : watching ? watched! : null;

  const oppPid = focus ? (focus.p1 === myPid ? focus.p2 : focus.p1) : null;
  const oppOffline = useDelayedFlag(!!focus && focus.status === 'active' && roomOnline && !!oppPid && !onlinePids.has(oppPid), 4000);
  const oppName = oppPid ? names[oppPid] || '…' : '…';

  const run = async (p: Promise<string | null>) => {
    setErr(await p);
  };

  const renderGame = (g: MiniGameRow, isWatching: boolean) => {
    const common = {
      game: g,
      myPid,
      names,
      busy: mg.busy,
      watching: isWatching,
      onRematch: () => void run(mg.rematch(g.id)),
      onLeave: () => (isWatching ? setWatchId(null) : void run(mg.leave(g.id))),
    };
    if (g.kind === 'ttt') {
      const state = parseTtt(g.state);
      if (!state) return <p className="mg-note">تعذّر عرض هذه المباراة.</p>;
      return <TicTacToeBoard {...common} state={state} onMove={(cell) => void run(mg.move(g.id, cell))} />;
    }
    const state = parseRps(g.state);
    if (!state) return <p className="mg-note">تعذّر عرض هذه المباراة.</p>;
    return (
      <RpsBoard
        {...common}
        state={state}
        onSubmit={async (round, choice) => {
          const e = await mg.submit(g.id, round, choice);
          setErr(e);
          return e;
        }}
        loadMyChoice={mg.myChoice}
      />
    );
  };

  const connectionWarn = !roomOnline || mg.connection === 'error';

  return (
    <aside className="panel mg-panel" ref={ref} tabIndex={-1} aria-label="ألعاب الحفل">
      <header className="mg-head">
        <h2>
          <Gamepad2 size={20} aria-hidden="true" />
          ألعاب الحفل
        </h2>
        <button type="button" className="mg-close" onClick={onClose} aria-label="إغلاق الألعاب">
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      <div className="pbody mg-body">
        <div className="mg-tabs" role="tablist">
          {([['duel', 'تحدّيات ثنائية'], ['salfa', 'برا السالفة']] as const).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={'mg-btn ghost' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
        {tab === 'salfa' ? (
          <>
            {mg.incoming.map((g) => (
              <InviteCard key={g.id} game={g} fromName={names[g.p1] || 'لاعب'} busy={mg.busy} onRespond={(id, ok) => { if (ok) setTab('duel'); void run(mg.respond(id, ok)); }} />
            ))}
            <BaraSalfa salfa={salfa} chat={chat} myPid={myPid} names={names} />
          </>
        ) : !mg.available ? (
          <p className="mg-note" role="status">
            ألعاب الحفل لم تُفعَّل على الخادم بعد. شغّل ملف <code>005_mini_games.sql</code> في Supabase ثم أعد تحميل الصفحة.
          </p>
        ) : (
          <>
            {connectionWarn && (
              <p className="mg-warn" role="status">
                <WifiOff size={16} aria-hidden="true" />
                الاتصال غير مستقر؛ قد تتأخر التحديثات حتى يعود.
              </p>
            )}

            {mg.notices.map((n) => {
              const other = n.p1 === myPid ? n.p2 : n.p1;
              return (
                <div key={n.id} className="mg-card" role="status">
                  <p className="mg-card-text">
                    <span>
                      {n.status === 'declined' ? 'رفض' : 'غادر'} <b dir="auto">{names[other] || 'اللاعب'}</b> {n.status === 'declined' ? 'التحدّي.' : `مباراة ${GAME_LABEL[n.kind]}.`}
                    </span>
                  </p>
                  <div className="mg-actions">
                    <button type="button" className="mg-btn ghost" onClick={() => mg.dismiss(n.id)}>
                      حسنًا
                    </button>
                  </div>
                </div>
              );
            })}

            {mg.incoming.map((g) => (
              <InviteCard key={g.id} game={g} fromName={names[g.p1] || 'لاعب'} busy={mg.busy} onRespond={(id, ok) => void run(mg.respond(id, ok))} />
            ))}

            {focus && focus.status === 'active' && oppOffline && (
              <p className="mg-warn" role="status">
                <WifiOff size={16} aria-hidden="true" />
                <span>
                  <b dir="auto">{oppName}</b> غير متصل الآن. يمكنك انتظار عودته، أو إنهاء المباراة من الزر أسفل اللوحة.
                </span>
              </p>
            )}

            {focus && focus.status === 'pending' && (
              <div className="mg-card waiting" role="status">
                <p className="mg-card-text">
                  <LoaderCircle size={18} className="mg-spin" aria-hidden="true" />
                  <span>
                    بانتظار رد <b dir="auto">{oppName}</b> على تحدّي {GAME_LABEL[focus.kind]}…
                  </span>
                </p>
                <div className="mg-actions">
                  <button type="button" className="mg-btn ghost" disabled={mg.busy} onClick={() => void run(mg.leave(focus.id))}>
                    إلغاء التحدّي
                  </button>
                </div>
              </div>
            )}

            {shown ? (
              renderGame(shown, shown !== focus)
            ) : !focus ? (
              <>
                <h3 className="mg-h">اختر لعبة</h3>
                <div className="mg-kinds" role="radiogroup" aria-label="اللعبة">
                  {KINDS.map((k) => (
                    <button
                      key={k.kind}
                      type="button"
                      role="radio"
                      aria-checked={kind === k.kind}
                      className={'mg-kind' + (kind === k.kind ? ' on' : '')}
                      onClick={() => setKind(k.kind)}
                    >
                      <span className="mg-kind-icon">{k.kind === 'ttt' ? <Grid3x3 size={22} aria-hidden="true" /> : <Hand size={22} aria-hidden="true" />}</span>
                      <b>{k.title}</b>
                      <small>{k.desc}</small>
                    </button>
                  ))}
                </div>

                <h3 className="mg-h">تحدَّ أحد الحاضرين</h3>
                {lobby.length === 0 ? (
                  <p className="mg-note">لا يوجد حاضرون آخرون بعد. شارك رابط الدعوة ليبدأ التحدّي.</p>
                ) : (
                  <ul className="mg-roster">
                    {lobby.map((p) => (
                      <li key={p.pid} className={'mg-player' + (p.online ? '' : ' off')}>
                        <i className={'mg-dot' + (p.online ? ' on' : '')} aria-hidden="true" />
                        <span className="mg-pname" dir="auto">
                          {p.name}
                          {ROLE_LABEL[p.role] && <em>{ROLE_LABEL[p.role]}</em>}
                        </span>
                        {p.online ? (
                          <button
                            type="button"
                            className="mg-btn small"
                            disabled={mg.busy || !roomOnline}
                            aria-label={`تحدَّ ${p.name} في ${GAME_LABEL[kind]}`}
                            onClick={() => void run(mg.challenge(kind, p.pid))}
                          >
                            <Swords size={15} aria-hidden="true" />
                            تحدَّ
                          </button>
                        ) : (
                          <span className="mg-offline">غير متصل</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {mg.watchable.length > 0 && (
                  <>
                    <h3 className="mg-h">مباريات جارية</h3>
                    <ul className="mg-roster">
                      {mg.watchable.map((g) => (
                        <li key={g.id} className="mg-player">
                          <span className="mg-pname" dir="auto">
                            {names[g.p1] || '…'} ضد {names[g.p2] || '…'}
                            <em>{GAME_LABEL[g.kind]}</em>
                          </span>
                          <button type="button" className="mg-btn small ghost" onClick={() => setWatchId(g.id)} aria-label={`شاهد مباراة ${names[g.p1] || ''} ضد ${names[g.p2] || ''}`}>
                            <Eye size={15} aria-hidden="true" />
                            شاهد
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            ) : null}

            {err && (
              <p className="mg-err" role="alert">
                {err}
              </p>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
