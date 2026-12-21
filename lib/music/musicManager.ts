import { WEDDING_TRACKS, trackById, type WeddingTrack } from './tracks';

export interface MusicManagerSnapshot {
  track: WeddingTrack | null;
  playing: boolean;
  loading: boolean;
  volume: number;
  position: number;
  duration: number;
  /** صار خطأ في التشغيل (ملف مفقود مثلًا) */
  errored: boolean;
  /** المتصفح يحتاج تفاعل المستخدم قبل تشغيل الصوت */
  needsUserGesture: boolean;
}

type Listener = (s: MusicManagerSnapshot) => void;

/**
 * مدير تشغيل واحد لكل صفحة: عنصر <audio> واحد فقط، لا يُعاد إنشاؤه مع كل
 * تصيير React. المكوّنات تشترك في التغييرات عبر subscribe/unsubscribe.
 */
class MusicManager {
  private audio: HTMLAudioElement | null = null;
  private listeners = new Set<Listener>();
  private state: MusicManagerSnapshot = {
    track: null,
    playing: false,
    loading: false,
    volume: 0.7,
    position: 0,
    duration: 0,
    errored: false,
    needsUserGesture: false,
  };
  /** هل المطلوب حاليًا أن يكون الصوت شغّالًا */
  private want = false;
  /** تستدعى عند انتهاء المقطع؛ طبقة المزامنة وحدها تقرر الانتقال */
  onEnded: (() => void) | null = null;
  private posTimer: ReturnType<typeof setInterval> | null = null;

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audio) {
      const el = new Audio();
      el.preload = 'auto';
      el.volume = this.state.volume;
      el.addEventListener('loadstart', () => this.patch({ loading: true, errored: false }));
      el.addEventListener('canplay', () => this.patch({ loading: false }));
      el.addEventListener('error', () => this.patch({ loading: false, errored: true, playing: false }));
      el.addEventListener('ended', () => this.onEnded?.());
      el.addEventListener('playing', () => this.patch({ playing: true, needsUserGesture: false, errored: false }));
      el.addEventListener('pause', () => {
        // إيقاف من النظام (مكالمة، سماعة، خلفية): أظهر زر التفعيل
        if (el.paused) this.patch({ playing: false, needsUserGesture: this.want && !el.ended });
      });
      el.addEventListener('durationchange', () => this.patch({ duration: el.duration || 0 }));
      this.audio = el;
      this.posTimer = setInterval(() => {
        if (!this.audio) return;
        this.patch({ position: this.audio.currentTime || 0 });
      }, 500);
    }
    return this.audio;
  }

  private patch(partial: Partial<MusicManagerSnapshot>) {
    this.state = { ...this.state, ...partial };
    this.listeners.forEach((l) => l(this.state));
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => {
      this.listeners.delete(fn);
    };
  }

  getSnapshot(): MusicManagerSnapshot {
    return this.state;
  }

  setVolume(v: number) {
    const vol = Math.max(0, Math.min(1, v));
    const el = this.ensureAudio();
    if (el) el.volume = vol;
    this.patch({ volume: vol });
  }

  /** يحمّل مقطعًا جديدًا ويشغّله من موضع معيّن (بالثواني) */
  private loadTrack(track: WeddingTrack, atSeconds: number, autoplay: boolean) {
    const el = this.ensureAudio();
    if (!el) return;
    if (this.state.errored || !el.src.endsWith(track.url)) {
      el.src = track.url;
    }
    this.patch({ track, position: atSeconds, errored: false });
    try {
      el.currentTime = atSeconds;
    } catch {
      /* قد يفشل قبل اكتمال التحميل، سنعيد الضبط عند canplay إذا لزم */
    }
    this.want = autoplay;
    if (autoplay) void this.play();
    else {
      el.pause();
      this.patch({ playing: false, needsUserGesture: false });
    }
  }

  async play(): Promise<void> {
    const el = this.ensureAudio();
    if (!el) return;
    if (this.state.track && (!el.src || this.state.errored)) el.src = this.state.track.url;
    if (!el.src) return;
    this.want = true;
    const src = el.src;
    try {
      await el.play();
      if (!this.want) el.pause();
      else this.patch({ playing: true, needsUserGesture: false });
    } catch (e) {
      // تجاهل الإلغاء الناتج عن تبديل المقطع أو الإيقاف السريع
      if (!this.want || el.src !== src || (e as Error).name === 'AbortError') return;
      const blocked = (e as Error).name === 'NotAllowedError';
      this.patch({ playing: false, needsUserGesture: blocked, errored: !blocked });
    }
  }

  pause() {
    this.want = false;
    this.audio?.pause();
    this.patch({ playing: false, needsUserGesture: false });
  }

  seekTo(seconds: number) {
    if (this.audio) {
      try {
        this.audio.currentTime = seconds;
      } catch {
        /* ignore */
      }
    }
    this.patch({ position: seconds });
  }

  /** إيقاف كامل عند مغادرة الغرفة */
  stop() {
    this.pause();
    this.audio?.removeAttribute('src');
    this.audio?.load();
    this.patch({ track: null, position: 0, duration: 0, loading: false, errored: false });
  }

  /** تُستخدم من طبقة المزامنة: طبّق حالة موسيقى مشتركة قادمة من الشبكة */
  applyRemote(trackId: string | null, playing: boolean, positionSeconds: number) {
    const track = trackById(trackId);
    if (!track) {
      this.pause();
      this.patch({ track: null });
      return;
    }
    const sameTrack = this.state.track?.id === track.id;
    if (!sameTrack) {
      this.loadTrack(track, positionSeconds, playing);
      return;
    }
    // نفس المقطع: صحّح الانحراف الزمني فقط إن كان واضحًا، لا نلمس التشغيل كل نبضة
    const drift = Math.abs((this.audio?.currentTime ?? 0) - positionSeconds);
    if (drift > 2) this.seekTo(positionSeconds);
    const dur = this.audio?.duration || 0;
    if (!playing) {
      if (this.want) this.pause();
    } else if (!(dur && positionSeconds >= dur - 1) && (!this.want || this.audio?.paused) && !this.state.needsUserGesture) {
      void this.play();
    }
  }

  dispose() {
    if (this.posTimer) clearInterval(this.posTimer);
    this.posTimer = null;
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio = null;
    }
    this.listeners.clear();
  }
}

/** نسخة واحدة لكل تبويب متصفح — لا تُنشئ MusicManager آخر */
export const musicManager = typeof window !== 'undefined' ? new MusicManager() : (null as unknown as MusicManager);
