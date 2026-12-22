'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '@/lib/supabase';

export interface SalfaState {
  phase: 'lobby' | 'play' | 'vote' | 'guess' | 'result';
  round: number;
  version: number;
  host: string | null;
  turn: string | null;
  target: string | null;
  turnNo: number;
  category: string | null;
  options: string[] | null;
  accused: string | null;
  result: {
    winner: 'group' | 'outsider' | 'none';
    reason: 'escaped' | 'guessed' | 'missed' | 'forfeit' | 'outsider_left' | 'not_enough';
    outsider: string;
    word: string;
    guess: string | null;
    tally: Record<string, number>;
  } | null;
  age: number;
  players: { pid: string; name: string; inRound: boolean; voted: boolean }[];
  joined: boolean;
  inRound: boolean;
  outsider: boolean;
  word: string | null;
  myVote: string | null;
}

export type SalfaAction = 'join' | 'leave' | 'beat' | 'start' | 'next' | 'open_vote' | 'vote' | 'close_vote' | 'guess' | 'skip_guess';

const ERRORS: [string, string][] = [
  ['need three players', 'تحتاج اللعبة إلى ثلاثة لاعبين على الأقل.'],
  ['host only', 'هذا الإجراء لمنظّم الجولة فقط.'],
  ['already voted', 'سبق أن صوّتّ.'],
  ['too early', 'ما زال الوقت مبكرًا، انتظر قليلًا.'],
  ['stale', 'تغيّرت الجولة، تم تحديث الشاشة.'],
  ['wrong phase', 'تغيّرت المرحلة، تم تحديث الشاشة.'],
  ['not joined', 'خرجت من اللعبة، انضم من جديد.'],
  ['wedding ended', 'انتهى هذا الحفل.'],
];

export function useSalfa({ weddingId, myPid }: { weddingId: string; myPid: string }) {
  const [state, setState] = useState<SalfaState | null>(null);
  const [connection, setConnection] = useState<'connecting' | 'live' | 'error'>('connecting');
  const [available, setAvailable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  // لا نقبل ردًّا أقدم من الحالة المعروضة
  const ingest = useCallback((next: SalfaState) => {
    setState((cur) => (cur && next.version < cur.version ? cur : next));
  }, []);

  const load = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) return;
    const { data, error: e } = await sb.rpc('salfa_state', { p_wedding: weddingId });
    if (e) {
      if (e.code === 'PGRST202' || /schema cache|Could not find/i.test(e.message)) setAvailable(false);
      else setError('تعذّر تحميل اللعبة.');
      return;
    }
    setAvailable(true);
    setError(null);
    ingest(data as SalfaState);
  }, [weddingId, ingest]);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    let dead = false;
    void load();
    const ch = sb
      .channel('salfa:' + weddingId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'salfa_games', filter: `wedding_id=eq.${weddingId}` }, () => void load())
      .subscribe((s) => {
        if (dead) return;
        if (s === 'SUBSCRIBED') {
          setConnection('live');
          void load();
        } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') setConnection('error');
      });
    return () => {
      dead = true;
      void sb.removeChannel(ch);
    };
  }, [weddingId, load]);

  const call = useCallback(
    async (action: SalfaAction, arg?: string, round?: number) => {
      const sb = getSupabase();
      if (!sb) return 'الاتصال غير متاح.';
      const { data, error: e } = await sb.rpc('salfa_act', { p_wedding: weddingId, p_action: action, p_round: round ?? null, p_arg: arg ?? null });
      if (e) {
        void load();
        return ERRORS.find(([k]) => e.message.includes(k))?.[1] ?? 'تعذّر تنفيذ الإجراء، حاول مرة أخرى.';
      }
      ingest(data as SalfaState);
      return null;
    },
    [weddingId, load, ingest],
  );

  const act = useCallback(
    async (action: SalfaAction, arg?: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        setError(await call(action, arg, state?.round));
      } catch {
        setError('تعذّر الاتصال بالخادم.');
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [call, state?.round],
  );

  // نبض الحضور ما دمت منضمًّا (حتى لو أُغلقت لوحة الألعاب)
  const joined = !!state?.joined;
  useEffect(() => {
    if (!joined) return;
    const beat = () => void call('beat');
    const t = setInterval(beat, 15_000);
    const onVisible = () => document.visibilityState === 'visible' && beat();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', beat);
    beat();
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', beat);
    };
  }, [joined, call]);

  const attention =
    state?.inRound &&
    ((state.phase === 'play' && (state.turn === myPid || state.target === myPid)) ||
      (state.phase === 'vote' && !state.myVote) ||
      (state.phase === 'guess' && state.outsider))
      ? 1
      : 0;

  return { state, connection, available, busy, error, act, reload: load, attention };
}

export type SalfaApi = ReturnType<typeof useSalfa>;
