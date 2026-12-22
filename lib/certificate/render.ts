/** رسم الشهادة على canvas (المتصفح يتولّى تشكيل العربية واتجاهها)، ثم تغليف نفس الصورة في PDF بحجم A4. */
export interface CertificateData {
  groom: string;
  bride: string;
  groomSignature: string;
  brideSignature: string;
  date: string;
  reference: string;
}

const W = 2480; // A4 بدقة 300dpi
const H = 3508;
const NAVY = '#17264a';
const GOLD = '#a98434';
const MUTED = '#6d6251';

export async function drawCertificate(d: CertificateData): Promise<HTMLCanvasElement> {
  const sample = Object.values(d).join(' ') + 'شهادة زواج';
  const faces = await Promise.all([document.fonts.load('400 80px Amiri', sample), document.fonts.load('700 80px Amiri', sample)]);
  if (faces.some((f) => f.length === 0)) throw new Error('font');

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('canvas');

  const paper = c.createRadialGradient(W / 2, H * 0.45, 200, W / 2, H / 2, H * 0.7);
  paper.addColorStop(0, '#fdf9ee');
  paper.addColorStop(1, '#f3e9d0');
  c.fillStyle = paper;
  c.fillRect(0, 0, W, H);

  const frame = (inset: number, width: number, color: string) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  };
  frame(90, 14, NAVY);
  frame(125, 4, GOLD);
  frame(160, 2, GOLD);

  const diamond = (x: number, y: number, r: number) => {
    c.fillStyle = GOLD;
    c.beginPath();
    c.moveTo(x, y - r);
    c.lineTo(x + r, y);
    c.lineTo(x, y + r);
    c.lineTo(x - r, y);
    c.fill();
  };
  // زخرفة الأركان: أقواس متداخلة ومعيّن
  for (const [x, y, sx, sy] of [[160, 160, 1, 1], [W - 160, 160, -1, 1], [160, H - 160, 1, -1], [W - 160, H - 160, -1, -1]]) {
    c.strokeStyle = GOLD;
    c.lineWidth = 4;
    for (const r of [120, 190]) {
      c.beginPath();
      c.moveTo(x + sx * r, y);
      c.quadraticCurveTo(x + sx * r * 0.25, y + sy * r * 0.25, x, y + sy * r);
      c.stroke();
    }
    diamond(x + sx * 48, y + sy * 48, 20);
  }

  const rule = (y: number, half: number) => {
    c.fillStyle = GOLD;
    c.fillRect(W / 2 - half, y - 2, half - 50, 4);
    c.fillRect(W / 2 + 50, y - 2, half - 50, 4);
    diamond(W / 2, y, 24);
  };
  /** نص متوسّط يصغر حتى يتّسع للعرض المتاح */
  const text = (value: string, y: number, size: number, color = NAVY, weight = 400, x = W / 2, max = W - 520) => {
    c.direction = 'rtl';
    c.textAlign = 'center';
    let s = size;
    do {
      c.font = `${weight} ${s}px Amiri`;
      s -= 4;
    } while (c.measureText(value).width > max && s > 24);
    c.fillStyle = color;
    c.fillText(value, x, y);
  };

  text('بسم الله الرحمن الرحيم', 430, 70, GOLD);
  text('شهادة زفاف تذكارية', 700, 190, NAVY, 700);
  rule(820, 620);
  text('نحتفي بكل محبة بالزفاف الافتراضي الذي جمع', 1010, 76, MUTED);
  text(d.groom, 1290, 170, NAVY, 700);
  text('و', 1480, 100, GOLD);
  text(d.bride, 1700, 170, NAVY, 700);
  rule(1850, 420);
  text('في يوم امتلأ بالفرح، تبادلا القبول ووقّعا العهد معًا،', 2030, 72);
  text('لتبقى هذه الصفحة ذكرى جميلة من ليلتهما.', 2160, 72);
  text('تاريخ الزفاف', 2390, 56, MUTED);
  text(d.date, 2490, 84, NAVY, 700);

  // في تخطيط RTL: العريس يمينًا والعروس يسارًا
  for (const [label, signature, x] of [['توقيع العريس', d.groomSignature, W * 0.71], ['توقيع العروس', d.brideSignature, W * 0.29]] as const) {
    text(signature, 2830, 100, NAVY, 400, x, 720);
    c.fillStyle = GOLD;
    c.fillRect(x - 390, 2880, 780, 4);
    text(label, 2970, 58, MUTED, 400, x, 720);
  }

  text(`الرقم المرجعي: \u2066${d.reference}\u2069`, 3140, 50, MUTED);
  text('تذكار لزفاف افتراضي، وليست عقد زواج رسميًا ولا قيمة قانونية لها.', 3250, 52, MUTED);
  return canvas;
}

/** ملف PDF من صفحة A4 واحدة تحمل صورة JPEG كما هي */
export async function canvasToPdf(canvas: HTMLCanvasElement): Promise<Blob> {
  const jpeg = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b?.type === 'image/jpeg' ? ok(b) : no(new Error('canvas'))), 'image/jpeg', 0.93));
  const parts: (string | Blob)[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (p: string | Blob) => {
    parts.push(p);
    length += typeof p === 'string' ? p.length : p.size; // كل النصوص ASCII
  };
  const obj = (body: string) => {
    offsets.push(length);
    push(`${offsets.length} 0 obj\n${body}\nendobj\n`);
  };
  const draw = 'q 595.28 0 0 841.89 0 0 cm /I Do Q';

  push('%PDF-1.4\n');
  obj('<</Type/Catalog/Pages 2 0 R>>');
  obj('<</Type/Pages/Kids[3 0 R]/Count 1>>');
  obj('<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I 5 0 R>>>>/Contents 4 0 R>>');
  obj(`<</Length ${draw.length}>>\nstream\n${draw}\nendstream`);
  offsets.push(length);
  push(`5 0 obj\n<</Type/XObject/Subtype/Image/Width ${canvas.width}/Height ${canvas.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.size}>>\nstream\n`);
  push(jpeg);
  push('\nendstream\nendobj\n');
  const xref = length;
  push(`xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}

export function certificateFilename(d: CertificateData): string {
  const clean = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().replace(/\s+/g, '-');
  return `wedding-certificate-${clean(d.groom)}-${clean(d.bride)}.pdf`;
}
