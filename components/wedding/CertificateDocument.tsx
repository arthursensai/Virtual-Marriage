'use client';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, LoaderCircle, Printer, RotateCcw, Share2 } from 'lucide-react';
import '@fontsource/amiri/400.css';
import '@fontsource/amiri/700.css';
import { getSupabase } from '@/lib/supabase';
import { canvasToPdf, certificateFilename, drawCertificate, type CertificateData } from '@/lib/certificate/render';
import './certificate.css';

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: CertificateData; image: string; file: File; url: string };

class Readable extends Error {}

async function fetchCertificate(weddingId: string): Promise<CertificateData> {
  const sb = getSupabase();
  if (!sb) throw new Readable('الاتصال غير متاح.');
  let token = (await sb.auth.getSession()).data.session?.access_token;
  if (!token) throw new Readable('انتهت جلستك. سجّل الدخول من جديد.');
  const get = () => fetch(`/api/certificate?wedding=${encodeURIComponent(weddingId)}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  let res = await get();
  if (res.status === 401) {
    token = (await sb.auth.refreshSession()).data.session?.access_token;
    if (token) res = await get();
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.reference) throw new Readable(body?.error ?? 'تعذّر تحميل الشهادة.');
  return body as CertificateData;
}

export default function CertificateDocument({ weddingId }: { weddingId: string }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState(false);
  const [locked, setLocked] = useState(false);

  // الملف يُجهَّز مسبقًا، فيعمل التنزيل والمشاركة مباشرة من ضغطة المستخدم (مهم على الهاتف)
  useEffect(() => {
    let dead = false;
    let url = '';
    setState({ status: 'loading' });
    setDone(false);
    (async () => {
      const data = await fetchCertificate(weddingId);
      const canvas = await drawCertificate(data);
      const pdf = await canvasToPdf(canvas);
      if (dead) return;
      url = URL.createObjectURL(pdf);
      const file = new File([pdf], certificateFilename(data), { type: 'application/pdf' });
      setState({ status: 'ready', data, image: canvas.toDataURL('image/jpeg', 0.93), file, url });
    })().catch((e) => {
      if (!dead) setState({ status: 'error', message: e instanceof Readable ? e.message : 'تعذّر تجهيز ملف الشهادة. تحقّق من الاتصال وأعد المحاولة.' });
    });
    return () => {
      dead = true;
      if (url) setTimeout(() => URL.revokeObjectURL(url), 60_000);
    };
  }, [weddingId, attempt]);

  const download = useCallback(() => {
    if (state.status !== 'ready' || locked) return;
    setLocked(true);
    const a = document.createElement('a');
    a.href = state.url;
    a.download = state.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setDone(true);
    setTimeout(() => setLocked(false), 2000);
  }, [state, locked]);

  if (state.status === 'loading') {
    return <p className="certdoc-note" role="status"><LoaderCircle size={18} className="certdoc-spin" aria-hidden="true" />جارٍ تجهيز الشهادة…</p>;
  }
  if (state.status === 'error') {
    return (
      <div className="certdoc">
        <p className="certdoc-note" role="alert">{state.message}</p>
        <button type="button" className="ghost" onClick={() => setAttempt((n) => n + 1)}><RotateCcw size={16} aria-hidden="true" />أعد المحاولة</button>
      </div>
    );
  }

  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [state.file] });
  return (
    <div className="certdoc">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="certdoc-preview" src={state.image} alt={`شهادة زفاف ${state.data.groom} و${state.data.bride}`} />
      <button type="button" className="primary" onClick={download} disabled={locked}><Download size={17} aria-hidden="true" />تنزيل PDF</button>
      <div className="certdoc-row">
        <button type="button" className="ghost" onClick={() => window.print()}><Printer size={16} aria-hidden="true" />طباعة</button>
        {canShare && (
          <button type="button" className="ghost" onClick={() => void navigator.share({ files: [state.file] }).catch(() => {})}><Share2 size={16} aria-hidden="true" />حفظ أو مشاركة</button>
        )}
      </div>
      {done && <p className="certdoc-note" role="status">بدأ التنزيل. إن لم يظهر الملف، استخدم «حفظ أو مشاركة» أو افتح الصفحة في Chrome أو Safari.</p>}
      {createPortal(<div className="certdoc-print"><img src={state.image} alt="" /></div>, document.body)}
    </div>
  );
}
