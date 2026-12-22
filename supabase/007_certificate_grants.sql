-- مسار /api/certificate يقرأ هذه الجداول بمفتاح service_role، وهو يحتاج GRANT صريحًا.
-- صلاحية قراءة فقط: لا تعدّل بيانات ولا سياسات RLS ولا صلاحيات anon / authenticated.
grant select on public.weddings, public.ceremonies, public.participants to service_role;
