'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { WEDDING_TRACKS, type WeddingTrack } from './tracks';
import { musicManager } from './musicManager';
import type { MusicState } from '../types';

export type { MusicState };

export const DEFAULT_MUSIC_STATE: MusicState = {
  trackId: null,
  playing: false,
  startedAt: null,
  positionAtStart: 0,
  updatedAt: 0,
};

/** الموضع الحالي المُحسَّب من الحالة المشتركة ولحظة الآن، بدل الاعتماد على نبضات متكرّرة */
export function computePosition(state: MusicState, nowMs: number): number {
  if (!state.trackId) return 0;
  if (!state.playing || state.startedAt == null) return Math.max(0, state.positionAtStart);
  return Math.max(0, state.positionAtStart + (nowMs - state.startedAt) / 1000);
}

function adjacentTrack(id: string | null, dir: 1 | -1): WeddingTrack | null {
  const list = WEDDING_TRACKS;
  if (!list.length) return null;
  const i = id ? list.findIndex((t) => t.id === id) : -1;
  return list[(i + dir + list.length) % list.length] ?? null;
}

interface UseMusicSyncOpts {
  /** حالة القناة: نتصرّف فقط عند 'online' */
  roomOnline: boolean;
  /** يبثّ حدثًا على قناة الحفل الموجودة (نفس قناة pos/react/chat) */
  roomSend: (event: 'music', payload: unknown) => void;
  /** يسجّل معالجًا لحدث بثّ قادم */
  roomOn: (event: 'music', fn: (payload: unknown) => void) => void;
  /** آخر حالة موسيقى معروفة من Presence العريس — تُستخدم فقط للانضمام المتأخر */
  presenceBaseline: MusicState | null;
  /** هل هذا العميل مخوَّل بالتحكّم (عريس/عروس) */
  canControl: boolean;
  /** جهاز واحد فقط يرسل النبضات وينتقل للمقطع التالي */
  isLeader: boolean;
}

export function useMusicSync(opts: UseMusicSyncOpts) {
  const [state, setState] = useState<MusicState>(DEFAULT_MUSIC_STATE);
  const stateRef = useRef(state);
  const { roomOn, roomSend, roomOnline, presenceBaseline, canControl, isLeader } = opts;

  /* updatedAt رقم إصدار تصاعدي: الأقدم يُهمل. و startedAt يُعاد ضبطه بساعة هذا
     الجهاز لأن ساعات الهواتف قد تختلف بدقائق */
  const apply = useCallback((s: MusicState) => {
    stateRef.current = s;
    setState(s);
  }, []);
  const receive = useCallback(
    (s: MusicState) => apply({ ...s, startedAt: s.playing ? Date.now() : null }),
    [apply],
  );

  /* من Presence: للمنضم المتأخر وبعد إعادة الاتصال */
  useEffect(() => {
    if (presenceBaseline?.trackId && presenceBaseline.updatedAt > stateRef.current.updatedAt) receive(presenceBaseline);
  }, [presenceBaseline, receive]);

  useEffect(() => {
    roomOn('music', (payload) => {
      const s = payload as MusicState;
      if (s.updatedAt >= stateRef.current.updatedAt) receive(s);
    });
  }, [roomOn, receive]);

  /* دفع الحالة الحالية إلى مدير التشغيل الفعلي في كل مرة تتغيّر */
  useEffect(() => {
    if (!musicManager) return;
    const pos = computePosition(state, Date.now());
    musicManager.applyRemote(state.trackId, state.playing, pos);
  }, [state]);

  /* نبضة كل 5 ثوانٍ (حتى أثناء الإيقاف) من القائد فقط */
  useEffect(() => {
    if (!isLeader || !roomOnline) return;
    const iv = setInterval(() => {
      const s = stateRef.current;
      if (!s.trackId) return;
      const next = { ...s, startedAt: s.playing ? Date.now() : null, positionAtStart: computePosition(s, Date.now()) };
      apply(next);
      roomSend('music', next);
    }, 5000);
    return () => clearInterval(iv);
  }, [isLeader, roomOnline, roomSend, apply]);

  const command = useCallback(
    (trackId: string, playing: boolean, positionAtStart: number) => {
      if (!canControl) return;
      const now = Date.now();
      const next = { trackId, playing, positionAtStart, startedAt: playing ? now : null, updatedAt: Math.max(now, stateRef.current.updatedAt + 1) };
      apply(next);
      if (roomOnline) roomSend('music', next);
    },
    [canControl, roomOnline, roomSend, apply],
  );

  const playTrack = useCallback((id: string) => command(id, true, 0), [command]);
  const resume = useCallback(() => {
    const s = stateRef.current;
    if (s.trackId) command(s.trackId, true, computePosition(s, Date.now()));
  }, [command]);
  const pause = useCallback(() => {
    const s = stateRef.current;
    if (s.trackId) command(s.trackId, false, computePosition(s, Date.now()));
  }, [command]);
  const step = useCallback(
    (dir: 1 | -1) => {
      const t = adjacentTrack(stateRef.current.trackId, dir);
      if (t) command(t.id, true, 0);
    },
    [command],
  );
  const next = useCallback(() => step(1), [step]);
  const prev = useCallback(() => step(-1), [step]);

  useEffect(() => {
    if (!musicManager) return;
    musicManager.onEnded = isLeader ? next : null;
    return () => {
      musicManager.onEnded = null;
    };
  }, [isLeader, next]);

  /* أوقف الصوت عند مغادرة الغرفة */
  useEffect(() => () => musicManager?.stop(), []);

  return { musicState: state, playTrack, resume, pause, next, prev };
}
