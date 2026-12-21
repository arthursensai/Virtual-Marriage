import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const fail = (status: number, error: string) =>
  Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function GET(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return fail(500, 'الخادم غير مهيأ');

  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return fail(401, 'سجّل الدخول أولًا');

  const { data: auth, error: authError } = await db.auth.getUser(token);
  if (authError || !auth.user) return fail(401, 'جلسة غير صالحة');

  const id = new URL(req.url).searchParams.get('wedding') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, 'طلب غير صالح');

  const { data: w, error: e1 } = await db
    .from('weddings')
    .select('husband_id, wife_id')
    .eq('id', id)
    .maybeSingle();

  if (e1) return fail(500, 'تعذّر التحقق');

  if (!w || (auth.user.id !== w.husband_id && auth.user.id !== w.wife_id)) {
    return fail(403, 'للزوجين فقط');
  }

  const [c, p] = await Promise.all([
    db.from('ceremonies')
      .select('groom_signature, bride_signature, completed_at')
      .eq('wedding_id', id)
      .maybeSingle(),

    db.from('participants')
      .select('role, display_name')
      .eq('wedding_id', id)
      .in('role', ['husband', 'wife']),
  ]);

  if (c.error || p.error) return fail(500, 'تعذّر إنشاء الشهادة');
  if (
    !c.data?.completed_at ||
    !c.data.groom_signature?.trim() ||
    !c.data.bride_signature?.trim()
  ) return fail(409, 'لم تكتمل المراسم بعد');

  const name = (r: string) =>
    esc(p.data.find((x) => x.role === r)?.display_name || (r === 'husband' ? 'العريس' : 'العروس'));

  const date = new Intl.DateTimeFormat('ar-MA-u-nu-latn', {
    dateStyle: 'long',
    timeZone: 'Africa/Casablanca',
  }).format(new Date(c.data.completed_at));

  const html = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>شهادة تذكارية</title>
<style>
@page{size:A4;margin:0}
*{box-sizing:border-box}
body{margin:0;font-family:Amiri,'Noto Naskh Arabic',serif;color:#1c2a4a;text-align:center;-webkit-print-color-adjust:exact;print-color-adjust:exact}
main{width:100%;max-width:210mm;aspect-ratio:210/297;margin:auto;padding:8%;border:5px solid #1c2a4a;outline:1px solid #b08d3c;outline-offset:-14px;display:flex;flex-direction:column;justify-content:space-between}
h1{font-size:clamp(28px,7vw,48px);border-bottom:2px solid #b08d3c}
h2{font-size:clamp(22px,5vw,34px);color:#991b1b}
.s{display:flex;justify-content:space-between;gap:16px}
.s div{flex:1;border-top:1px solid;font-size:22px}
</style>
<main>
<h1>شهادة زواج تذكارية</h1>
<p>تشهد هذه التذكارية على الزفاف الافتراضي بين</p>
<h2>${name('husband')}<br>و<br>${name('wife')}</h2>
<p>${date}</p>
<div class="s">
<div>توقيع العريس<br>${esc(c.data.groom_signature!)}</div>
<div>توقيع العروس<br>${esc(c.data.bride_signature!)}</div>
</div>
<small>تذكار افتراضي، ليس وثيقة رسمية وليست له أي قيمة قانونية.</small>
</main></html>`;

  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': 'attachment; filename="wedding-keepsake.html"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
