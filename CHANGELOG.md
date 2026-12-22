# Changelog (base 405a304) - not tested or built

## Event-critical fixes
- Ceremony and consent/signature broadcasts were sent but never received. Guests now get them instantly instead of via throttled presence.
- A missed ceremony broadcast no longer overrides newer presence state.
- Stale signatures from a previous round are ignored.
- Chat reloads recent messages after reconnecting.

## Guest experience and UI
- Lucide icons in the HUD, reactions, DJ panel, chat, ceremony buttons and certificate.
- Player list shows bride/groom as text. DJ transport buttons are ordered left to right.
- Retry button and waiting text on the entry screen; clearer connection error.
- Better labels for sound and reaction buttons; chat errors are announced.

## Known risks, deliberately not changed
- If the groom refreshes mid-ceremony, the ceremony resets. Keep that page open and the screen awake.
- Consent and signature need the bride online; the groom cannot act for her, so the ceremony waits.
- If fetching the bride code fails, "bride link" falls back to the guest code. Copy and check that link today.
- The HUD sound button mutes effects only, not music (use the DJ volume slider).
- Emoji remain in canvas name tags, mini-games, avatar screens and pages outside the wedding room.

## برا السالفة
- لعبة جماعية جديدة داخل «ألعاب الحفل» (3 لاعبين فأكثر).
- ترحيل جديد: `supabase/006_bara_salfa.sql` (يُشغَّل يدويًا). لا متغيرات بيئة جديدة.

## شهادة الزواج
- PDF حقيقي بحجم A4 مع معاينة مطابقة وطباعة ومشاركة.
- الشهادة تبقى متاحة للزوجين بعد إعادة تحميل الصفحة.
- تبعية جديدة: `@fontsource/amiri`. مطلوب `SUPABASE_SERVICE_ROLE_KEY` على الخادم.
