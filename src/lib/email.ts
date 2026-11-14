import type { AwardeeProfile, LetterTemplate } from '@/types';

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const DEFAULT_FUND_SUBJECT = 'Informasi {{jenisDana}} — {{jumlah}}';

export const DEFAULT_FUND_BODY = `Halo {{nama}},

Kami informasikan layanan pengajuan {{jenisDana}} sebesar {{jumlah}} untuk awardee aktif Kelurahan LPDP UI.

{{deskripsi}}

Dokumen yang perlu disiapkan:
{{dokumen}}

Ajukan melalui menu Layanan Pengajuan Dana di {{situs}}.

{{catatan}}

Salam,
AKSARA — Kelurahan LPDP UI 14.0`;

export const DEFAULT_BIRTHDAY_SUBJECT = 'Selamat Ulang Tahun, {{nama}}';

export const DEFAULT_BIRTHDAY_BODY = `Halo {{nama}},

Selamat ulang tahun! Keluarga besar Kelurahan LPDP UI 14.0 dan tim AKSARA mendoakan hal-hal baik untukmu di tahun ini.

Semoga sehat, bahagia, dimudahkan dalam studi dan pekerjaan, serta terus menjadi bagian dari rumah bersama ini.

{{pesanTambahan}}

Salam hangat,
AKSARA — Kelurahan LPDP UI 14.0`;

export function isValidEmail(value?: string): boolean {
  return Boolean(value && EMAIL_PATTERN.test(value.trim()));
}

export function awardeeStatus(
  awardee: Pick<AwardeeProfile, 'status'>,
): 'active' | 'alumni' {
  return awardee.status === 'alumni' ? 'alumni' : 'active';
}

export function isActiveAwardee(
  awardee: Pick<AwardeeProfile, 'status'>,
): boolean {
  return awardeeStatus(awardee) === 'active';
}

export function parseBirthDate(value?: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value?.trim() ?? '');
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function birthdayParts(
  value?: string,
): { month: number; day: number } | null {
  const date = parseBirthDate(value);
  if (!date) return null;
  return { month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function isBirthdayToday(
  birthDate?: string,
  today = new Date(),
): boolean {
  const parts = birthdayParts(birthDate);
  if (!parts) return false;
  return parts.month === today.getMonth() + 1 && parts.day === today.getDate();
}

export function daysUntilBirthday(
  birthDate?: string,
  today = new Date(),
): number | null {
  const parts = birthdayParts(birthDate);
  if (!parts) return null;

  const todayUtc = Date.UTC(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  let target = Date.UTC(today.getFullYear(), parts.month - 1, parts.day);
  if (target < todayUtc) {
    target = Date.UTC(today.getFullYear() + 1, parts.month - 1, parts.day);
  }
  return Math.round((target - todayUtc) / 86_400_000);
}

export function formatBirthday(value?: string): string {
  const date = parseBirthDate(value);
  if (!date) return '—';
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

export function formatDateLong(date: Date): string {
  return date.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function siteUrl(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin;
}

export function formatTemplateDocuments(
  template?: LetterTemplate | null,
): string {
  if (!template?.documents?.length) {
    return 'Tidak ada dokumen khusus yang perlu disiapkan.';
  }

  return template.documents
    .map((document, index) => {
      const number = document.numbered === false ? '-' : `${index + 1}.`;
      const suffix = document.required === false ? ' (opsional)' : ' (wajib)';
      return `${number} ${document.label}${suffix}`;
    })
    .join('\n');
}

export function fillPlaceholders(
  template: string,
  values: Record<string, string>,
): string {
  return template
    .replace(/{{\s*(\w+)\s*}}/g, (_match, key: string) => values[key] ?? '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function fundEmailValues(
  template: LetterTemplate,
  awardeeName: string,
): Record<string, string> {
  return {
    nama: awardeeName,
    jenisDana: template.type,
    jumlah: template.amount,
    deskripsi: template.description,
    dokumen: formatTemplateDocuments(template),
    catatan: template.formNote ? `Catatan: ${template.formNote}` : '',
    situs: siteUrl(),
  };
}

export function birthdayEmailValues(
  awardeeName: string,
  extraMessage = '',
): Record<string, string> {
  return {
    nama: awardeeName,
    pesanTambahan: extraMessage.trim(),
  };
}

export function birthdayMailId(awardeeId: string, year: number): string {
  return `birthday_${awardeeId.replace(/\//g, '_')}_${year}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderEmailHtml(subject: string, text: string): string {
  const paragraphs = escapeHtml(text)
    .split(/\n{2,}/)
    .map(
      (paragraph) =>
        `<p style="margin:0 0 14px;line-height:1.65;">${paragraph.replace(
          /\n/g,
          '<br />',
        )}</p>`,
    )
    .join('');

  return `<!doctype html>
<html lang="id">
  <body style="margin:0;padding:0;background:#f2f5fb;font-family:'Segoe UI',Arial,sans-serif;color:#102150;">
    <div style="max-width:600px;margin:0 auto;padding:24px 16px;">
      <div style="background:#0a1638;border-radius:16px 16px 0 0;padding:20px 24px;">
        <p style="margin:0;font-size:12px;letter-spacing:0.18em;text-transform:uppercase;color:#eac566;">Kelurahan LPDP UI 14.0</p>
        <p style="margin:6px 0 0;font-size:20px;font-weight:700;color:#ffffff;">AKSARA</p>
      </div>
      <div style="background:#ffffff;padding:24px;border:1px solid #d6e0f5;border-top:0;">
        <h1 style="margin:0 0 18px;font-size:18px;line-height:1.4;color:#0a1638;">${escapeHtml(
          subject,
        )}</h1>
        ${paragraphs}
      </div>
      <div style="background:#eef2fb;border:1px solid #d6e0f5;border-top:0;border-radius:0 0 16px 16px;padding:16px 24px;font-size:12px;line-height:1.6;color:#4f6fc4;">
        Email ini dikirim kepada awardee aktif Kelurahan LPDP UI 14.0. Jika Anda tidak ingin menerima email ini, silakan hubungi admin AKSARA.
      </div>
    </div>
  </body>
</html>`;
}
