import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const fail = (status: number, error: string, code?: string) =>
  Response.json({ error, code }, { status, headers: { 'Cache-Control': 'no-store' } });

/** يسجّل رمز الخطأ ورسالته فقط (بلا details لأنها قد تحوي بيانات الصف) */
function queryFail(
  table: 'weddings' | 'ceremonies' | 'participants',
  status: number,
  e: { code?: string; message?: string; hint?: string | null },
) {
  console.error(`certificate: ${table} query failed`, { status, code: e.code, message: e.message, hint: e.hint });
  const code = `${table.toUpperCase()}_QUERY_FAILED`;
  if (e.code === '42501') return fail(500, 'صلاحيات قاعدة البيانات على الخادم ناقصة', code);
  const what = { weddings: 'بيانات الزفاف', ceremonies: 'بيانات المراسم', participants: 'بيانات العروسين' }[table];
  return fail(500, `تعذّر قراءة ${what}. أعد المحاولة`, code);
}

export async function GET(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    console.error('certificate: NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing');
    return fail(500, 'خدمة الشهادة غير مهيأة على الخادم');
  }

  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return fail(401, 'سجّل الدخول أولًا');

  const { data: auth, error: authError } = await db.auth.getUser(token);
  if (authError || !auth.user) return fail(401, 'جلسة غير صالحة');

  const id = new URL(req.url).searchParams.get('wedding') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, 'طلب غير صالح');

  const { data: w, error: e1, status: s1 } = await db
    .from('weddings')
    .select('husband_id, wife_id')
    .eq('id', id)
    .maybeSingle();

  if (e1) return queryFail('weddings', s1, e1);

  if (!w || (auth.user.id !== w.husband_id && auth.user.id !== w.wife_id)) {
    return fail(403, 'للزوجين فقط');
  }

  const [c, p] = await Promise.all([
    db.from('ceremonies')
      .select('round, groom_signature, bride_signature, completed_at')
      .eq('wedding_id', id)
      .maybeSingle(),

    db.from('participants')
      .select('role, display_name')
      .eq('wedding_id', id)
      .in('role', ['husband', 'wife']),
  ]);

  // نسجّل الخطأين معًا إن فشل الاستعلامان
  if (c.error || p.error) {
    const fc = c.error ? queryFail('ceremonies', c.status, c.error) : null;
    const fp = p.error ? queryFail('participants', p.status, p.error) : null;
    return (fc ?? fp)!;
  }

  if (
    !c.data?.completed_at ||
    !c.data.groom_signature?.trim() ||
    !c.data.bride_signature?.trim()
  ) return fail(409, 'لم تكتمل المراسم بعد: يلزم توقيع العريس والعروس');

  const name = (r: string) => p.data.find((x) => x.role === r)?.display_name?.trim();
  const groom = name('husband');
  const bride = name('wife');
  if (!groom || !bride) return fail(409, 'اسم العريس أو العروس ناقص. اكتبا الاسمين من لوحة التخصيص ثم أعد المحاولة');

  const completed = new Date(c.data.completed_at);
  if (Number.isNaN(completed.getTime())) return fail(500, 'تاريخ المراسم غير صالح');
  const date = new Intl.DateTimeFormat('ar-MA-u-nu-latn', {
    dateStyle: 'long',
    timeZone: 'Africa/Casablanca',
  }).format(completed);

  return Response.json(
    {
      groom,
      bride,
      groomSignature: c.data.groom_signature.trim(),
      brideSignature: c.data.bride_signature.trim(),
      date,
      reference: `VW-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}-${c.data.round}`,
    },
    { headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } },
  );
}
