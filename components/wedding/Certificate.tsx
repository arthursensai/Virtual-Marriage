'use client';
import { Palette, RotateCcw } from 'lucide-react';
import { getSupabase } from '@/lib/supabase';

export default function Certificate({
  g, b, count, isGroom, onAgain, onLobby, onClose, downloadId,
}: {
  g: string; b: string; count: number; isGroom: boolean; onAgain: () => void; onLobby: () => void; onClose: () => void; downloadId?: string;
}) {
  const download = async () => {
    const token = (await getSupabase()?.auth.getSession())?.data.session?.access_token;
    const res = await fetch(`/api/certificate?wedding=${downloadId}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return alert('تعذّر تنزيل الشهادة.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await res.blob());
    a.download = 'wedding-keepsake.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  let d: string;
  try {
    d = new Date().toLocaleDateString('ar-MA-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    d = new Date().toLocaleDateString();
  }
  return (
    <div className="overlay">
      <div className="cert" role="dialog" aria-label="شهادة الزواج الودّي">
        <small>مكتب التوثيق الودّي</small>
        <h2>شهادة زواج ودّي</h2>
        <small>بتاريخ {d}</small>
        <div className="names">
          <span>{g}</span>
          <br />و<br />
          <span>{b}</span>
        </div>
        <p>تم الزفاف الافتراضي بحضور {count} من الضيوف الأعزاء، وبعد قراءة العقد والتوقيع عليه أمام الجميع.</p>
        <div className="stamp">مصادَق<br />عليه<br />بالضحك</div>
        <p className="warn">وثيقة للتسلية فقط، ولا تغني عن عقد الزواج الرسمي.</p>
        {downloadId && <button className="primary" onClick={download}>تنزيل الشهادة</button>}
        <div className="c-actions">
          {isGroom && <button className="ghost" onClick={onAgain}><RotateCcw className="ic" size={16} strokeWidth={1.8} aria-hidden="true" />أعد الحفل</button>}
          {isGroom && <button className="ghost" onClick={onLobby}><Palette className="ic" size={16} strokeWidth={1.8} aria-hidden="true" />عدّل المظهر</button>}
          <button className="ghost" onClick={onClose}>إغلاق</button>
        </div>
      </div>
    </div>
  );
}
