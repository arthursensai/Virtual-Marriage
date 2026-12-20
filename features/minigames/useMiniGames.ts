'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import {
  GAME_COLS,
  INVITE_TTL_MS,
  awaitingMe,
  isOpenStatus,
  type GameKind,
  type MiniGameRow,
  type RpsChoice,
} from '@/lib/miniGames/types';

export type GamesConnection = 'connecting' | 'live' | 'error';

const ERRORS: [string, string][] = [
  ['you are already in a game', 'أنت في مباراة جارية بالفعل.'],
  ['opponent is busy', 'هذا اللاعب في مباراة أخرى الآن.'],
  ['opponent not in this wedding', 'هذا اللاعب ليس في هذا الحفل.'],
  ['invalid opponent', 'لا يمكنك تحدّي نفسك.'],
  ['not your turn', 'ليس دورك الآن.'],
  ['cell already taken', 'هذه الخانة مشغولة.'],
  ['invalid cell', 'خانة غير صالحة.'],
  ['game is not active', 'المباراة لم تعد جارية.'],
  ['game is not finished', 'المباراة لم تنتهِ بعد.'],
  ['challenge expired', 'انتهت مهلة التحدّي.'],
  ['challenge is no longer open', 'لم يعد هذا التحدّي متاحًا.'],
  ['only the challenged player can respond', 'هذا التحدّي ليس موجّهًا إليك.'],
  ['choice already submitted', 'سبق أن اخترت في هذه الجولة.'],
  ['stale round', 'انتهت هذه الجولة، اختر مجددًا.'],
  ['invalid choice', 'اختيار غير صالح.'],
  ['opponent left', 'غادر الخصم المباراة.'],
  ['not a player', 'أنت لست لاعبًا في هذه المباراة.'],
  ['not a participant', 'أنت لست ضمن ضيوف هذا الحفل.'],
  ['wedding ended', 'انتهى هذا الحفل.'],
  ['not authenticated', 'سجّل الدخول أولًا.'],
  ['game not found', 'لم تعد هذه المباراة موجودة.'],
  ['Could not find the function', 'ألعاب الحفل لم تُفعَّل على الخادم بعد.'],
  ['schema cache', 'ألعاب الحفل لم تُفعَّل على الخادم بعد.'],
];

/** رسالة عربية مفهومة لأخطاء الخادم المتوقعة */
export function gameErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : '';
  const hit = ERRORS.find(([k]) => m.includes(k));
  return hit ? hit[1] : 'تعذّر تنفيذ الإجراء، حاول مرة أخرى.';
}

function isRow(v: unknown): v is MiniGameRow {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.wedding_id === 'string' &&
    (r.kind === 'ttt' || r.kind === 'rps') &&
    typeof r.p1 === 'string' &&
    typeof r.p2 === 'string' &&
    typeof r.status === 'string' &&
    typeof r.version === 'number'
  );
}

const byUpdatedDesc = (a: MiniGameRow, b: MiniGameRow) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0);

/**
 * ألعاب الحفل (إكس أو + حجر ورقة مقص).
 * - الحالة العامة في جدول mini_games وتصل لكل أعضاء الحفل عبر Realtime postgres_changes (لا استطلاع دوري).
 * - كل الإجراءات عبر دوال RPC في الخادم تتحقق من الهوية والدور؛ العميل لا يحسم أي نتيجة.
 * - التحديثات تُرتَّب بحقل version فلا يطغى حدث قديم متأخر على حالة أحدث.
 */
export function useMiniGames({ weddingId, myPid }: { weddingId: string; myPid: string }) {
  const [games, setGames] = useState<Record<string, MiniGameRow>>({});
  const [connection, setConnection] = useState<GamesConnection>('connecting');
  const [available, setAvailable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState<Record<string, true>>({});
  const [now, setNow] = useState(() => Date.now());

  const busyRef = useRef(false);
  const aliveRef = useRef(false);
  const gamesRef = useRef(games);
  gamesRef.current = games;
  /** وقت وصول كل صف عندنا (بساعة الجهاز) — نقيس به انتهاء مهلة التحدّي دون الاعتماد على فرق الساعات مع الخادم */
  const seenAt = useRef(new Map<string, number>());

  const ingest = useCallback((rows: MiniGameRow[]) => {
    if (rows.length === 0) return;
    const t = Date.now();
    for (const r of rows) if (!seenAt.current.has(r.id)) seenAt.current.set(r.id, t);
    setGames((cur) => {
      let next = cur;
      for (const r of rows) {
        const old = next[r.id];
        if (old && old.version >= r.version) continue; // حدث قديم أو مكرّر
        if (next === cur) next = { ...cur };
        next[r.id] = r;
      }
      return next;
    });
  }, []);

  /** تحميل المباريات المفتوحة + مطابقة ما تغيّر أثناء انقطاعنا (يُستدعى عند كل اشتراك/إعادة اشتراك فقط) */
  const load = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) return;
    const { data, error } = await sb
      .from('mini_games')
      .select(GAME_COLS)
      .eq('wedding_id', weddingId)
      .in('status', ['pending', 'active'])
      .order('updated_at', { ascending: false })
      .limit(100);
    if (!aliveRef.current) return;
    if (error) {
      if (error.code === 'PGRST205' || error.code === '42P01' || /schema cache|does not exist/i.test(error.message)) setAvailable(false);
      return;
    }
    setAvailable(true);
    const rows = (data ?? []).filter(isRow);
    ingest(rows);

    const open = new Set(rows.map((r) => r.id));
    const stale = Object.values(gamesRef.current)
      .filter((g) => isOpenStatus(g.status) && !open.has(g.id))
      .map((g) => g.id);
    if (stale.length === 0) return;
    const res = await sb.from('mini_games').select(GAME_COLS).in('id', stale);
    if (!aliveRef.current || res.error) return;
    const found = (res.data ?? []).filter(isRow);
    ingest(found);
    const gone = stale.filter((id) => !found.some((r) => r.id === id));
    if (gone.length > 0) {
      setGames((cur) => {
        const next = { ...cur };
        gone.forEach((id) => delete next[id]);
        return next;
      });
    }
  }, [weddingId, ingest]);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    aliveRef.current = true;
    setConnection('connecting');
    const ch = sb
      .channel('mg:' + weddingId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mini_games', filter: `wedding_id=eq.${weddingId}` }, (p) => {
        if (p.eventType === 'DELETE') return;
        if (isRow(p.new)) ingest([p.new]);
      })
      .subscribe((s) => {
        if (!aliveRef.current) return;
        if (s === 'SUBSCRIBED') {
          setConnection('live');
          void load(); // بعد كل (إعادة) اشتراك نسدّ أي فجوة بين التحميل والأحداث
        } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') {
          setConnection('error');
        }
      });
    return () => {
      aliveRef.current = false;
      void sb.removeChannel(ch);
    };
  }, [weddingId, ingest, load]);

  /* ---- مؤقّت خفيف لانتهاء مهلة التحدّيات، يعمل فقط وأنا طرف في تحدٍّ معلّق ---- */
  const hasMyPending = useMemo(
    () => Object.values(games).some((g) => g.status === 'pending' && (g.p1 === myPid || g.p2 === myPid)),
    [games, myPid],
  );
  useEffect(() => {
    if (!hasMyPending) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, [hasMyPending]);

  /* ---- مشتقّات العرض ---- */
  const view = useMemo(() => {
    const all = Object.values(games);
    const mine = all.filter((g) => g.p1 === myPid || g.p2 === myPid);
    const expired = (g: MiniGameRow) => now - (seenAt.current.get(g.id) ?? now) > INVITE_TTL_MS;

    const incoming = mine.filter((g) => g.status === 'pending' && g.p2 === myPid && !expired(g)).sort(byUpdatedDesc);
    const outgoing = mine.find((g) => g.status === 'pending' && g.p1 === myPid && !expired(g)) ?? null;
    const active = mine.filter((g) => g.status === 'active').sort(byUpdatedDesc)[0] ?? null;
    const finished =
      mine
        .filter((g) => g.status === 'finished' && !dismissed[g.id] && g.ended_by !== myPid)
        .sort(byUpdatedDesc)[0] ?? null;
    const notices = mine
      .filter((g) => (g.status === 'declined' || g.status === 'abandoned') && g.ended_by !== myPid && !dismissed[g.id])
      .sort(byUpdatedDesc);
    const watchable = all.filter((g) => g.status === 'active' && g.p1 !== myPid && g.p2 !== myPid).sort(byUpdatedDesc);

    const focus = active ?? outgoing ?? finished;
    const attention = incoming.length + (active && awaitingMe(active, myPid) ? 1 : 0);
    const pids = Array.from(new Set(all.flatMap((g) => [g.p1, g.p2])));
    return { incoming, focus, notices, watchable, attention, pids };
  }, [games, myPid, now, dismissed]);

  /* ---- الإجراءات: كلها عبر RPC، وتُعيد رسالة خطأ للعرض أو null عند النجاح ---- */
  const act = useCallback(
    async (rpc: string, args: Record<string, unknown>): Promise<string | null> => {
      const sb = getSupabase();
      if (!sb) return 'الاتصال غير متاح.';
      if (busyRef.current) return 'انتظر لحظة، الإجراء السابق ما زال قيد التنفيذ.';
      busyRef.current = true;
      setBusy(true);
      try {
        const { data, error } = await sb.rpc(rpc, args);
        if (error) {
          void load(); // قد تكون حالتنا قديمة (خصم غادر، جولة انتهت…): نزامن مرة واحدة
          return gameErrorMessage(error);
        }
        if (isRow(data)) ingest([data]);
        return null;
      } catch {
        return 'تعذّر الاتصال بالخادم، حاول مرة أخرى.';
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [load, ingest],
  );

  const challenge = useCallback((kind: GameKind, opponentPid: string) => act('mini_game_challenge', { p_wedding: weddingId, p_kind: kind, p_opponent: opponentPid }), [act, weddingId]);
  const respond = useCallback((gameId: string, accept: boolean) => act('mini_game_respond', { p_game: gameId, p_accept: accept }), [act]);
  const move = useCallback((gameId: string, cell: number) => act('mini_game_ttt_move', { p_game: gameId, p_cell: cell }), [act]);
  const submit = useCallback((gameId: string, round: number, choice: RpsChoice) => act('mini_game_rps_submit', { p_game: gameId, p_round: round, p_choice: choice }), [act]);
  const rematch = useCallback((gameId: string) => act('mini_game_rematch', { p_game: gameId }), [act]);
  const dismiss = useCallback((gameId: string) => setDismissed((d) => ({ ...d, [gameId]: true })), []);
  const leave = useCallback(
    async (gameId: string) => {
      const err = await act('mini_game_leave', { p_game: gameId });
      if (!err) dismiss(gameId);
      return err;
    },
    [act, dismiss],
  );

  /** اختياري أنا فقط في الجولة الحالية (لاستعادة العرض بعد إعادة تحميل الصفحة) */
  const myChoice = useCallback(async (gameId: string): Promise<RpsChoice | null> => {
    const sb = getSupabase();
    if (!sb) return null;
    const { data, error } = await sb.rpc('mini_game_rps_my_choice', { p_game: gameId });
    if (error) return null;
    return data === 'rock' || data === 'paper' || data === 'scissors' ? data : null;
  }, []);

  return {
    games,
    connection,
    available,
    busy,
    incoming: view.incoming,
    focus: view.focus,
    notices: view.notices,
    watchable: view.watchable,
    attention: view.attention,
    pids: view.pids,
    challenge,
    respond,
    move,
    submit,
    rematch,
    leave,
    dismiss,
    myChoice,
  };
}

export type MiniGamesApi = ReturnType<typeof useMiniGames>;
