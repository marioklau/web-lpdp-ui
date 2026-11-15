import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cake,
  CheckCircle2,
  Clock3,
  Eye,
  FileText,
  History,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Send,
  Settings2,
  Trash2,
} from 'lucide-react';
import { useConfirm } from '@/components/admin/confirm';
import { useContent } from '@/lib/contentContext';
import {
  EmptyState,
  Field,
  SectionHeader,
  btnDanger,
  btnGhost,
  btnGold,
  inputClass,
  textareaClass,
} from '@/components/admin/ui';
import {
  DEFAULT_BIRTHDAY_BODY,
  DEFAULT_BIRTHDAY_SUBJECT,
  DEFAULT_FUND_BODY,
  DEFAULT_FUND_SUBJECT,
  awardeeStatus,
  birthdayEmailValues,
  birthdayMailId,
  daysUntilBirthday,
  fillPlaceholders,
  formatBirthday,
  formatDateLong,
  fundEmailValues,
  isBirthdayToday,
  isValidEmail,
  renderEmailHtml,
} from '@/lib/email';
import {
  deleteMailQueueItem,
  fetchMailQueueItems,
  isFirebaseConfigured,
  queueMail,
  queueMailBatch,
  subscribeMailQueue,
  type MailQueueItem,
} from '@/lib/firebase';
import { useAwardeeContacts } from '@/lib/useAwardeeContacts';
import type { AwardeeProfile } from '@/types';

type EmailSection = 'fund' | 'birthday' | 'history';

interface RecipientInfo {
  awardee: AwardeeProfile;
  email: string;
  birthDate: string;
}

interface Notice {
  tone: 'success' | 'error' | 'info';
  message: string;
}

const AUTO_SEND_KEY = 'lpdp_birthday_autosend';

const sections: {
  id: EmailSection;
  label: string;
  icon: typeof Mail;
}[] = [
  { id: 'fund', label: 'Informasi Dana', icon: FileText },
  { id: 'birthday', label: 'Ulang Tahun', icon: Cake },
  { id: 'history', label: 'Riwayat Email', icon: History },
];

function NoticeBox({ notice }: { notice: Notice }) {
  const tone =
    notice.tone === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
      : notice.tone === 'error'
        ? 'border-red-200 bg-red-50 text-red-700'
        : 'border-gold-200 bg-gold-50 text-gold-800';
  const Icon =
    notice.tone === 'success'
      ? CheckCircle2
      : notice.tone === 'error'
        ? AlertTriangle
        : Clock3;

  return (
    <div className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${tone}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{notice.message}</span>
    </div>
  );
}

function deliveryBadge(state: string): { label: string; className: string } {
  switch (state) {
    case 'SUCCESS':
      return {
        label: 'Terkirim',
        className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      };
    case 'ERROR':
      return {
        label: 'Gagal',
        className: 'border-red-200 bg-red-50 text-red-700',
      };
    case 'PENDING':
    case 'PROCESSING':
      return {
        label: 'Sedang diproses',
        className: 'border-gold-200 bg-gold-50 text-gold-800',
      };
    default:
      return {
        label: 'Menunggu diproses',
        className: 'border-navy-200 bg-navy-50 text-navy-700',
      };
  }
}

function mailTypeLabel(type?: string): string {
  if (type === 'fund-info') return 'Informasi Dana';
  if (type === 'birthday') return 'Ulang Tahun';
  if (type === 'test') return 'Uji Kirim';
  return 'Email';
}

function formatDateTime(value: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SetupGuide() {
  return (
    <details className="mb-5 rounded-xl border border-gold-200 bg-gold-50 px-4 py-3 text-sm text-gold-800">
      <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold">
        <Settings2 className="h-4 w-4" /> Cara mengaktifkan pengiriman email
      </summary>
      <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed">
        <li>
          Buka Firebase Console → <strong>Extensions</strong> → cari{' '}
          <strong>Trigger Email from Firestore</strong> → <strong>Install</strong>.
        </li>
        <li>
          Saat instalasi, isi SMTP dan alamat pengirim yang sudah diverifikasi.
          Contoh: Gmail <code>smtp.gmail.com:465</code> + App Password 16
          karakter; Resend <code>smtp.resend.com:465</code>, user{' '}
          <code>resend</code>, password API key; SendGrid{' '}
          <code>smtp.sendgrid.net:587</code>, user <code>apikey</code>, password
          API key.
        </li>
        <li>
          Biarkan nama koleksi default <code>mail</code> agar sesuai dengan
          panel ini.
        </li>
        <li>
          Terapkan aturan Firestore terbaru:{' '}
          <code>npx firebase-tools deploy --only firestore:rules</code> (atau{' '}
          <code>firebase deploy --only firestore:rules</code> bila CLI sudah
          terpasang). Pastikan project aktif sama dengan{' '}
          <code>VITE_FIREBASE_PROJECT_ID</code>.
        </li>
        <li>
          Kembali ke panel ini dan gunakan tombol{' '}
          <strong>Kirim uji ke email admin</strong> sebelum mengirim massal.
        </li>
      </ol>
      <p className="mt-2 text-xs leading-relaxed">
        Jangan menaruh kredensial SMTP di aplikasi atau chat; simpan hanya di
        konfigurasi ekstensi Firebase.
      </p>
      <p className="mt-2 text-xs leading-relaxed">
        Selama ekstensi belum aktif, email tetap tersimpan di antrean dan
        berstatus “Menunggu diproses”. Email yang diantrekan sebelum ekstensi
        terpasang tidak diproses otomatis; hapus lalu antrekan ulang setelah
        ekstensi aktif. Perhatikan juga batas harian penyedia SMTP agar
        pengiriman massal tidak terblokir.
      </p>
      <p className="mt-2 text-xs leading-relaxed">
        Catatan: layanan Firebase Extensions dijadwalkan berhenti pada 31 Maret
        2027. Instalasi yang sudah berjalan tetap berfungsi, tetapi untuk jangka
        panjang siapkan Cloud Function pengirim email sendiri dengan SMTP yang
        sama.
      </p>
    </details>
  );
}

export default function EmailTab({ adminEmail }: { adminEmail: string }) {
  const confirmDialog = useConfirm();
  const {
    awardees,
    letterTemplates,
    provinces,
    loading: contentLoading,
  } = useContent();
  const directory = useAwardeeContacts();

  const [section, setSection] = useState<EmailSection>('fund');
  const [today, setToday] = useState(() => new Date());

  const recipients = useMemo<RecipientInfo[]>(() => {
    return awardees
      .filter(
        (awardee) =>
          !awardee.isSample && awardeeStatus(awardee) === 'active',
      )
      .map((awardee) => {
        const contact = directory.contacts[awardee.id];
        return {
          awardee,
          email: contact?.email?.trim() ?? '',
          birthDate: contact?.birthDate ?? '',
        };
      });
  }, [awardees, directory.contacts]);

  const mailable = useMemo(
    () => recipients.filter((item) => isValidEmail(item.email)),
    [recipients],
  );
  const missingEmail = recipients.length - mailable.length;

  const provinceName = useMemo(
    () => new Map(provinces.map((province) => [province.id, province.name])),
    [provinces],
  );

  // -------------------------------------------------------------------------
  // Informasi dana
  // -------------------------------------------------------------------------

  const [templateId, setTemplateId] = useState('');
  const [fundSubject, setFundSubject] = useState(DEFAULT_FUND_SUBJECT);
  const [fundBody, setFundBody] = useState(DEFAULT_FUND_BODY);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('all');
  const [sendingFund, setSendingFund] = useState(false);
  const [fundNotice, setFundNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (!templateId && letterTemplates.length) {
      setTemplateId(letterTemplates[0].id);
    }
  }, [letterTemplates, templateId]);

  const activeTemplate = useMemo(
    () =>
      letterTemplates.find((template) => template.id === templateId) ??
      letterTemplates[0] ??
      null,
    [letterTemplates, templateId],
  );
  const activeTemplateId = activeTemplate?.id ?? '';

  useEffect(() => {
    setFundSubject(DEFAULT_FUND_SUBJECT);
    setFundBody(DEFAULT_FUND_BODY);
  }, [activeTemplateId]);

  const mailableIds = useMemo(
    () => new Set(mailable.map((item) => item.awardee.id)),
    [mailable],
  );

  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => mailableIds.has(id)));
  }, [mailableIds]);

  const filteredRecipients = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return mailable.filter(({ awardee, email }) => {
      if (
        provinceFilter !== 'all' &&
        awardee.provinceId !== provinceFilter
      ) {
        return false;
      }
      if (!keyword) return true;
      return (
        awardee.name.toLowerCase().includes(keyword) ||
        email.toLowerCase().includes(keyword)
      );
    });
  }, [mailable, provinceFilter, search]);

  const selectedRecipients = useMemo(
    () => mailable.filter((item) => selectedIds.includes(item.awardee.id)),
    [mailable, selectedIds],
  );

  const previewRecipient =
    selectedRecipients[0] ?? filteredRecipients[0] ?? mailable[0] ?? null;

  const previewValues = useMemo(
    () =>
      activeTemplate && previewRecipient
        ? fundEmailValues(activeTemplate, previewRecipient.awardee.name)
        : {},
    [activeTemplate, previewRecipient],
  );
  const previewSubject = fillPlaceholders(fundSubject, previewValues);
  const previewBody = fillPlaceholders(fundBody, previewValues);

  const toggleRecipient = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const selectAllFiltered = () => {
    setSelectedIds((prev) => [
      ...new Set([...prev, ...filteredRecipients.map((item) => item.awardee.id)]),
    ]);
  };

  const resetRecipientFilters = () => {
    setSearch('');
    setProvinceFilter('all');
  };

  const sendFundInfo = async () => {
    if (!activeTemplate) {
      setFundNotice({
        tone: 'error',
        message: 'Pilih template surat terlebih dahulu.',
      });
      return;
    }
    if (!isFirebaseConfigured) {
      setFundNotice({
        tone: 'error',
        message:
          'Firebase belum dikonfigurasi. Email tidak dapat diantrekan dari mode lokal.',
      });
      return;
    }
    if (!selectedRecipients.length) {
      setFundNotice({
        tone: 'error',
        message: 'Pilih minimal satu awardee penerima.',
      });
      return;
    }
    const approved = await confirmDialog({
      title: 'Antrekan Email Informasi Dana',
      message: `Antrekan email "${previewSubject}" untuk ${selectedRecipients.length} awardee aktif?`,
      confirmLabel: 'Ya, antrekan',
    });
    if (!approved) return;

    setSendingFund(true);
    setFundNotice(null);

    const mails = selectedRecipients.map(({ awardee, email }) => {
      const values = fundEmailValues(activeTemplate, awardee.name);
      const subject = fillPlaceholders(fundSubject, values);
      const text = fillPlaceholders(fundBody, values);
      return {
        to: email,
        subject,
        text,
        html: renderEmailHtml(subject, text),
        meta: {
          type: 'fund-info',
          awardeeId: awardee.id,
          awardeeName: awardee.name,
          templateId: activeTemplate.id,
          templateType: activeTemplate.type,
          sentBy: adminEmail,
        },
      };
    });

    const result = await queueMailBatch(mails);
    setSendingFund(false);
    setSelectedIds([]);

    if (result.failed === 0) {
      setFundNotice({
        tone: 'success',
        message: `${result.queued} email informasi dana diantrekan. Pantau status pengiriman di tab Riwayat Email.`,
      });
    } else {
      setFundNotice({
        tone: 'error',
        message: `${result.queued} email diantrekan, ${result.failed} gagal. Penerima yang berhasil sudah masuk antrean — periksa Riwayat Email sebelum memilih ulang.`,
      });
    }
  };

  const sendFundTest = async () => {
    if (!activeTemplate) return;
    if (!isFirebaseConfigured) {
      setFundNotice({
        tone: 'error',
        message: 'Firebase belum dikonfigurasi.',
      });
      return;
    }
    if (!isValidEmail(adminEmail)) {
      setFundNotice({
        tone: 'error',
        message: 'Email admin tidak tersedia pada sesi ini.',
      });
      return;
    }

    const values = fundEmailValues(activeTemplate, 'Admin AKSARA');
    const subject = `[UJI] ${fillPlaceholders(fundSubject, values)}`;
    const text = fillPlaceholders(fundBody, values);
    const queued = await queueMail({
      to: adminEmail,
      subject,
      text,
      html: renderEmailHtml(subject, text),
      meta: { type: 'test', templateId: activeTemplate.id, sentBy: adminEmail },
    });

    setFundNotice(
      queued
        ? {
            tone: 'success',
            message: `Email uji diantrekan ke ${adminEmail}. Cek status di tab Riwayat Email.`,
          }
        : {
            tone: 'error',
            message:
              'Gagal mengantrekan email uji. Periksa login dan aturan Firestore.',
          },
    );
  };

  // -------------------------------------------------------------------------
  // Ulang tahun
  // -------------------------------------------------------------------------

  const [birthdaySubject, setBirthdaySubject] = useState(
    DEFAULT_BIRTHDAY_SUBJECT,
  );
  const [birthdayBody, setBirthdayBody] = useState(DEFAULT_BIRTHDAY_BODY);
  const [extraMessage, setExtraMessage] = useState('');
  const [sentMap, setSentMap] = useState<Record<string, MailQueueItem>>({});
  const [statusReady, setStatusReady] = useState(!isFirebaseConfigured);
  const [sendingBirthday, setSendingBirthday] = useState(false);
  const [birthdayNotice, setBirthdayNotice] = useState<Notice | null>(null);
  const [autoSend, setAutoSend] = useState(() => {
    try {
      return localStorage.getItem(AUTO_SEND_KEY) === '1';
    } catch {
      return false;
    }
  });
  const autoRan = useRef(false);

  const year = today.getFullYear();
  const todayBirthdays = useMemo(
    () => mailable.filter((item) => isBirthdayToday(item.birthDate, today)),
    [mailable, today],
  );
  const birthdayIds = useMemo(
    () =>
      todayBirthdays.map((item) =>
        birthdayMailId(item.awardee.id, year),
      ),
    [todayBirthdays, year],
  );

  const refreshBirthdayStatus = useCallback(async () => {
    if (!isFirebaseConfigured || birthdayIds.length === 0) {
      setSentMap({});
      setStatusReady(true);
      return;
    }

    setStatusReady(false);
    const items = await fetchMailQueueItems(birthdayIds);
    const next: Record<string, MailQueueItem> = {};
    items.forEach((item, id) => {
      next[id] = item;
    });
    setSentMap(next);
    setStatusReady(true);
  }, [birthdayIds]);

  useEffect(() => {
    void refreshBirthdayStatus();
  }, [refreshBirthdayStatus]);

  const unsentBirthdays = useMemo(
    () =>
      todayBirthdays.filter(
        (item) => !sentMap[birthdayMailId(item.awardee.id, year)],
      ),
    [sentMap, todayBirthdays, year],
  );
  const sentCount = todayBirthdays.length - unsentBirthdays.length;

  const upcomingBirthdays = useMemo(() => {
    return mailable
      .map((recipient) => ({
        recipient,
        days: daysUntilBirthday(recipient.birthDate, today),
      }))
      .filter(
        (
          entry,
        ): entry is { recipient: RecipientInfo; days: number } =>
          entry.days !== null && entry.days > 0 && entry.days <= 14,
      )
      .sort(
        (a, b) =>
          a.days - b.days ||
          a.recipient.awardee.name.localeCompare(
            b.recipient.awardee.name,
            'id',
          ),
      );
  }, [mailable, today]);

  const birthdayPreviewRecipient =
    unsentBirthdays[0] ?? todayBirthdays[0] ?? null;
  const birthdayPreviewValues = birthdayPreviewRecipient
    ? birthdayEmailValues(
        birthdayPreviewRecipient.awardee.name,
        extraMessage,
      )
    : {};
  const birthdayPreviewSubject = fillPlaceholders(
    birthdaySubject,
    birthdayPreviewValues,
  );
  const birthdayPreviewBody = fillPlaceholders(
    birthdayBody,
    birthdayPreviewValues,
  );

  const sendBirthdayEmails = useCallback(
    async (
      targets: RecipientInfo[],
      silent = false,
    ): Promise<{ queued: number; failed: number }> => {
      if (!targets.length) return { queued: 0, failed: 0 };
      if (!isFirebaseConfigured) {
        if (!silent) {
          setBirthdayNotice({
            tone: 'error',
            message: 'Firebase belum dikonfigurasi.',
          });
        }
        return { queued: 0, failed: 0 };
      }

      setSendingBirthday(true);
      if (!silent) setBirthdayNotice(null);

      let queued = 0;
      let failed = 0;

      for (const { awardee, email } of targets) {
        const values = birthdayEmailValues(awardee.name, extraMessage);
        const subject = fillPlaceholders(birthdaySubject, values);
        const text = fillPlaceholders(birthdayBody, values);
        const ok = await queueMail({
          id: birthdayMailId(awardee.id, year),
          to: email,
          subject,
          text,
          html: renderEmailHtml(subject, text),
          meta: {
            type: 'birthday',
            awardeeId: awardee.id,
            awardeeName: awardee.name,
            period: String(year),
            sentBy: adminEmail,
          },
        });
        if (ok) queued += 1;
        else failed += 1;
      }

      setSendingBirthday(false);
      await refreshBirthdayStatus();

      if (!silent) {
        setBirthdayNotice(
          failed === 0
            ? {
                tone: 'success',
                message: `${queued} ucapan ulang tahun diantrekan. Pantau status di tab Riwayat Email.`,
              }
            : {
                tone: 'error',
                message: `${queued} ucapan diantrekan, ${failed} gagal. Kemungkinan email sudah pernah dikirim tahun ini.`,
              },
        );
      }

      return { queued, failed };
    },
    [
      adminEmail,
      birthdayBody,
      birthdaySubject,
      extraMessage,
      refreshBirthdayStatus,
      year,
    ],
  );

  const handleSendBirthdays = async () => {
    if (!unsentBirthdays.length) return;
    const approved = await confirmDialog({
      title: 'Antrekan Ucapan Ulang Tahun',
      message: `Antrekan ucapan ulang tahun untuk ${unsentBirthdays.length} awardee hari ini?`,
      confirmLabel: 'Ya, antrekan',
    });
    if (!approved) return;
    await sendBirthdayEmails(unsentBirthdays);
  };

  const toggleAutoSend = (checked: boolean) => {
    setAutoSend(checked);
    if (!checked) autoRan.current = false;
    try {
      localStorage.setItem(AUTO_SEND_KEY, checked ? '1' : '0');
    } catch {
      /* penyimpanan lokal tidak tersedia */
    }
  };

  useEffect(() => {
    if (section !== 'birthday') return;
    if (!autoSend || autoRan.current) return;
    if (!isFirebaseConfigured || contentLoading || directory.loading) return;
    if (!statusReady) return;

    if (!unsentBirthdays.length) {
      autoRan.current = true;
      return;
    }

    autoRan.current = true;
    void sendBirthdayEmails(unsentBirthdays, true).then((result) => {
      setBirthdayNotice(
        result.failed === 0
          ? {
              tone: 'info',
              message: `${result.queued} ucapan ulang tahun hari ini diantrekan otomatis sesuai pengaturan.`,
            }
          : {
              tone: 'error',
              message: `${result.queued} ucapan diantrekan, ${result.failed} gagal. Buka tab Riwayat Email untuk memeriksa.`,
            },
      );
    });
  }, [
    autoSend,
    contentLoading,
    directory.loading,
    section,
    sendBirthdayEmails,
    statusReady,
    unsentBirthdays,
  ]);

  // -------------------------------------------------------------------------
  // Riwayat email
  // -------------------------------------------------------------------------

  const [mailItems, setMailItems] = useState<MailQueueItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(
    isFirebaseConfigured,
  );
  const [historyError, setHistoryError] = useState('');
  const [historyNote, setHistoryNote] = useState('');

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setMailItems([]);
      setHistoryLoading(false);
      return;
    }

    setHistoryLoading(true);
    const unsubscribe = subscribeMailQueue(
      (items) => {
        setMailItems(items);
        setHistoryLoading(false);
      },
      (message) => {
        setHistoryError(message);
        setHistoryLoading(false);
      },
    );
    return unsubscribe;
  }, []);

  const historyStats = useMemo(() => {
    const stats = { total: mailItems.length, success: 0, pending: 0, error: 0 };
    mailItems.forEach((item) => {
      if (item.state === 'SUCCESS') stats.success += 1;
      else if (item.state === 'ERROR') stats.error += 1;
      else stats.pending += 1;
    });
    return stats;
  }, [mailItems]);

  const removeMailItem = async (item: MailQueueItem) => {
    const approved = await confirmDialog({
      title: 'Hapus Riwayat Email',
      message: `Hapus riwayat email "${item.subject}" ke ${item.to}? Jika email sudah terkirim, awardee dapat menerima email ulang setelah ini.`,
      confirmLabel: 'Hapus',
      tone: 'danger',
    });
    if (!approved) return;
    const deleted = await deleteMailQueueItem(item.id);
    setHistoryNote(
      deleted
        ? 'Riwayat email dihapus.'
        : 'Gagal menghapus riwayat email. Periksa login dan aturan Firestore.',
    );
    if (deleted && item.meta.type === 'birthday') {
      await refreshBirthdayStatus();
    }
  };

  const refreshAll = () => {
    autoRan.current = false;
    setToday(new Date());
    void directory.refresh();
  };

  const sendDisabled = !isFirebaseConfigured || !statusReady;

  return (
    <div>
      <SectionHeader
        title="Email Awardee"
        desc="Kirim informasi dana dari template surat dan ucapan ulang tahun ke awardee aktif. Email masuk ke antrean Firestore lalu dikirim oleh ekstensi Trigger Email."
        action={
          <button
            className={btnGhost}
            onClick={refreshAll}
            disabled={directory.loading}
          >
            <RefreshCw
              className={`h-4 w-4 ${directory.loading ? 'animate-spin' : ''}`}
            />
            Muat Ulang
          </button>
        }
      />

      {!isFirebaseConfigured && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-gold-200 bg-gold-50 px-4 py-3 text-sm text-gold-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Mode lokal: pratinjau email tetap bisa dipakai, tetapi pengiriman
            memerlukan Firebase dan ekstensi Trigger Email.
          </span>
        </div>
      )}

      {directory.error && (
        <div className="mb-4 flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between">
          <span>{directory.error}</span>
          <button
            className={btnGhost}
            onClick={() => void directory.refresh()}
            disabled={directory.loading}
          >
            <RefreshCw
              className={`h-4 w-4 ${directory.loading ? 'animate-spin' : ''}`}
            />
            Muat Ulang
          </button>
        </div>
      )}

      <SetupGuide />

      <div className="mb-5 flex flex-wrap gap-2">
        {sections.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setSection(item.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
                active
                  ? 'bg-navy-900 text-gold-300'
                  : 'border border-navy-200 text-navy-700 hover:bg-navy-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {section === 'fund' && (
        <div className="space-y-5">
          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <h3 className="font-serif text-lg font-semibold text-navy-900">
                1. Pilih template surat
              </h3>
              <span className="text-xs text-navy-500">
                {letterTemplates.length} template tersedia
              </span>
            </div>
            {letterTemplates.length === 0 ? (
              <EmptyState message="Belum ada template surat. Tambahkan template di tab Template Surat." />
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {letterTemplates.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => setTemplateId(template.id)}
                    className={`rounded-xl border p-3 text-left transition ${
                      activeTemplate?.id === template.id
                        ? 'border-gold-400 bg-gold-50 ring-1 ring-gold-300'
                        : 'border-navy-100 bg-white hover:border-navy-300'
                    }`}
                  >
                    <span className="text-xs font-semibold uppercase tracking-wide text-gold-700">
                      {template.amount}
                    </span>
                    <span className="mt-1 block font-semibold text-navy-900">
                      {template.type}
                    </span>
                    <span className="mt-0.5 block text-xs text-navy-500">
                      {template.title}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-navy-100 bg-navy-50/50 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif text-lg font-semibold text-navy-900">
                  2. Susun email
                </h3>
                <button
                  className={btnGhost}
                  onClick={() => {
                    setFundSubject(DEFAULT_FUND_SUBJECT);
                    setFundBody(DEFAULT_FUND_BODY);
                  }}
                >
                  Pulihkan
                </button>
              </div>
              <div className="mt-3 space-y-3">
                <Field
                  label="Subjek"
                  hint="Placeholder: {{nama}}, {{jenisDana}}, {{jumlah}}."
                >
                  <input
                    className={inputClass}
                    value={fundSubject}
                    maxLength={300}
                    onChange={(event) => setFundSubject(event.target.value)}
                  />
                </Field>
                <Field
                  label="Isi email"
                  hint="Placeholder: {{nama}}, {{jenisDana}}, {{jumlah}}, {{deskripsi}}, {{dokumen}}, {{catatan}}, {{situs}}."
                >
                  <textarea
                    className={`${textareaClass} min-h-[240px]`}
                    value={fundBody}
                    maxLength={20000}
                    onChange={(event) => setFundBody(event.target.value)}
                  />
                </Field>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    className={btnGhost}
                    onClick={() => void sendFundTest()}
                    disabled={!isFirebaseConfigured || !isValidEmail(adminEmail)}
                  >
                    <Mail className="h-4 w-4" /> Kirim uji ke email admin
                  </button>
                  {!isValidEmail(adminEmail) && (
                    <span className="text-xs text-navy-500">
                      Email admin tidak tersedia pada sesi ini.
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-navy-100 bg-white p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-navy-500">
                <Eye className="h-4 w-4" />
                Pratinjau untuk{' '}
                {previewRecipient
                  ? previewRecipient.awardee.name
                  : 'penerima pertama'}
              </div>
              <div className="mt-3 rounded-lg border border-navy-100 bg-white p-4">
                <p className="border-b border-navy-100 pb-3 font-semibold text-navy-900">
                  {previewSubject || 'Subjek email'}
                </p>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-navy-700">
                  {previewBody ||
                    'Pilih template dan penerima untuk melihat pratinjau email.'}
                </p>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-navy-500">
                Pratinjau memakai nama penerima pertama yang dipilih. Setiap
                penerima mendapat email personal.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-navy-100 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-serif text-lg font-semibold text-navy-900">
                  3. Pilih penerima
                </h3>
                <p className="text-xs text-navy-500">
                  {recipients.length} awardee aktif · {mailable.length} punya
                  email valid · {selectedIds.length} dipilih
                  {directory.loading ? ' · memuat kontak...' : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className={btnGhost} onClick={selectAllFiltered}>
                  Pilih hasil filter
                </button>
                <button
                  className={btnGhost}
                  onClick={() => setSelectedIds([])}
                  disabled={selectedIds.length === 0}
                >
                  Kosongkan
                </button>
              </div>
            </div>

            {missingEmail > 0 && (
              <p className="mt-3 rounded-lg border border-gold-200 bg-gold-50 px-3 py-2 text-xs leading-relaxed text-gold-800">
                {missingEmail} awardee aktif belum punya email valid dan tidak
                akan menerima email. Lengkapi email di tab{' '}
                <strong>Awardee</strong>.
              </p>
            )}

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
                <input
                  className={`${inputClass} pl-10`}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Cari nama atau email..."
                />
              </div>
              <select
                className={`${inputClass} sm:w-56`}
                value={provinceFilter}
                onChange={(event) => setProvinceFilter(event.target.value)}
              >
                <option value="all">Semua provinsi</option>
                {provinces.map((province) => (
                  <option key={province.id} value={province.id}>
                    {province.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-3 max-h-[340px] overflow-auto rounded-lg border border-navy-100">
              {mailable.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    message={
                      directory.loading
                        ? 'Memuat kontak awardee...'
                        : 'Belum ada awardee aktif dengan email valid. Isi email di tab Awardee, lalu klik Simpan Perubahan.'
                    }
                  />
                </div>
              ) : filteredRecipients.length === 0 ? (
                <div className="flex flex-col items-center gap-3 p-4 text-center">
                  <p className="text-sm text-navy-500">
                    {mailable.length} awardee punya email, tetapi tidak ada yang
                    cocok dengan pencarian/filter provinsi.
                  </p>
                  <button className={btnGhost} onClick={resetRecipientFilters}>
                    Hapus filter
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-navy-50">
                  {filteredRecipients.map(({ awardee, email }) => {
                    const checked = selectedIds.includes(awardee.id);
                    return (
                      <li key={awardee.id}>
                        <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-navy-50/60">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRecipient(awardee.id)}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-navy-900">
                              {awardee.name}
                            </span>
                            <span className="block truncate text-xs text-navy-500">
                              {email}
                            </span>
                          </span>
                          <span className="hidden text-xs text-navy-500 sm:block">
                            {provinceName.get(awardee.provinceId) ??
                              awardee.provinceId}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-navy-100 bg-navy-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-navy-700">
              {selectedRecipients.length} email siap diantrekan.
            </p>
            <button
              className={btnGold}
              onClick={() => void sendFundInfo()}
              disabled={
                sendingFund ||
                !isFirebaseConfigured ||
                selectedRecipients.length === 0 ||
                !activeTemplate
              }
            >
              {sendingFund ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {sendingFund
                ? 'Mengantrekan...'
                : 'Antrekan Email Informasi Dana'}
            </button>
          </div>

          {fundNotice && <NoticeBox notice={fundNotice} />}
        </div>
      )}

      {section === 'birthday' && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-navy-100 bg-navy-50/50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-navy-500">
                Hari ini
              </p>
              <p className="mt-1 text-sm font-semibold text-navy-900">
                {formatDateLong(today)}
              </p>
            </div>
            <div className="rounded-xl border border-navy-100 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-navy-500">
                Ulang tahun hari ini
              </p>
              <p className="mt-1 font-serif text-2xl font-bold text-navy-900">
                {todayBirthdays.length}
              </p>
            </div>
            <div className="rounded-xl border border-navy-100 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-navy-500">
                Sudah diantrekan tahun ini
              </p>
              <p className="mt-1 font-serif text-2xl font-bold text-navy-900">
                {sentCount}
              </p>
            </div>
          </div>

          <label className="flex items-start gap-3 rounded-xl border border-navy-100 p-4">
            <input
              type="checkbox"
              className="mt-1"
              checked={autoSend}
              onChange={(event) => toggleAutoSend(event.target.checked)}
            />
            <span>
              <span className="block text-sm font-medium text-navy-900">
                Kirim otomatis saat tab ini dibuka
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-navy-500">
                Saat admin membuka tab Ulang Tahun dan opsi aktif, ucapan untuk
                ulang tahun hari ini langsung diantrekan. Setiap awardee hanya
                menerima satu kali per tahun. Pengiriman terjadwal penuh tanpa
                membuka panel memerlukan Cloud Function/cron.
              </span>
            </span>
          </label>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-navy-100 bg-navy-50/50 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif text-lg font-semibold text-navy-900">
                  Susun ucapan
                </h3>
                <button
                  className={btnGhost}
                  onClick={() => {
                    setBirthdaySubject(DEFAULT_BIRTHDAY_SUBJECT);
                    setBirthdayBody(DEFAULT_BIRTHDAY_BODY);
                    setExtraMessage('');
                  }}
                >
                  Pulihkan
                </button>
              </div>
              <div className="mt-3 space-y-3">
                <Field
                  label="Subjek"
                  hint="Placeholder: {{nama}}."
                >
                  <input
                    className={inputClass}
                    value={birthdaySubject}
                    maxLength={300}
                    onChange={(event) =>
                      setBirthdaySubject(event.target.value)
                    }
                  />
                </Field>
                <Field
                  label="Isi email"
                  hint="Placeholder: {{nama}}, {{pesanTambahan}}."
                >
                  <textarea
                    className={`${textareaClass} min-h-[200px]`}
                    value={birthdayBody}
                    maxLength={20000}
                    onChange={(event) => setBirthdayBody(event.target.value)}
                  />
                </Field>
                <Field
                  label="Pesan tambahan (opsional)"
                  hint="Akan disisipkan ke placeholder {{pesanTambahan}}."
                >
                  <textarea
                    className={`${textareaClass} min-h-[80px]`}
                    value={extraMessage}
                    maxLength={1000}
                    onChange={(event) => setExtraMessage(event.target.value)}
                    placeholder="Contoh: Sampai jumpa di kegiatan kelurahan berikutnya!"
                  />
                </Field>
              </div>
            </div>

            <div className="rounded-xl border border-navy-100 bg-white p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-navy-500">
                <Eye className="h-4 w-4" />
                Pratinjau ucapan
              </div>
              <div className="mt-3 rounded-lg border border-navy-100 bg-white p-4">
                <p className="border-b border-navy-100 pb-3 font-semibold text-navy-900">
                  {birthdayPreviewSubject || 'Subjek email'}
                </p>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-navy-700">
                  {birthdayPreviewBody ||
                    'Belum ada awardee yang berulang tahun hari ini.'}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-navy-100 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-semibold text-navy-900">
                Daftar ulang tahun hari ini
              </h3>
              {!statusReady && (
                <span className="inline-flex items-center gap-1 text-xs text-navy-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Memeriksa
                  status pengiriman...
                </span>
              )}
            </div>

            {todayBirthdays.length === 0 ? (
              <EmptyState message="Tidak ada awardee aktif yang berulang tahun hari ini." />
            ) : (
              <ul className="divide-y divide-navy-50 rounded-lg border border-navy-100">
                {todayBirthdays.map((recipient) => {
                  const { awardee, email, birthDate } = recipient;
                  const queued = sentMap[birthdayMailId(awardee.id, year)];
                  const badge = queued ? deliveryBadge(queued.state) : null;
                  return (
                    <li
                      key={awardee.id}
                      className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-navy-900">
                          {awardee.name}
                        </p>
                        <p className="truncate text-xs text-navy-500">
                          {email} · {formatBirthday(birthDate)}
                        </p>
                        {queued?.state === 'ERROR' && (
                          <p className="mt-0.5 text-xs text-red-600">
                            Pengiriman gagal. Hapus dari Riwayat Email lalu
                            kirim ulang.
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {badge && (
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        )}
                        {!queued && (
                          <button
                            className={btnGhost}
                            onClick={() => void sendBirthdayEmails([recipient])}
                            disabled={sendingBirthday || sendDisabled}
                          >
                            <Send className="h-3.5 w-3.5" /> Kirim
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-navy-500">
                {unsentBirthdays.length} awardee belum menerima ucapan tahun
                ini.
              </p>
              <button
                className={btnGold}
                onClick={() => void handleSendBirthdays()}
                disabled={
                  sendingBirthday ||
                  sendDisabled ||
                  unsentBirthdays.length === 0
                }
              >
                {sendingBirthday ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Cake className="h-4 w-4" />
                )}
                {sendingBirthday
                  ? 'Mengantrekan...'
                  : `Antrekan ${unsentBirthdays.length} Ucapan`}
              </button>
            </div>
          </div>

          {upcomingBirthdays.length > 0 && (
            <div className="rounded-xl border border-navy-100 p-4">
              <h3 className="font-serif text-lg font-semibold text-navy-900">
                Ulang tahun 14 hari ke depan
              </h3>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {upcomingBirthdays.map(({ recipient, days }) => (
                  <li
                    key={recipient.awardee.id}
                    className="rounded-lg bg-navy-50/60 px-3 py-2"
                  >
                    <p className="text-sm font-medium text-navy-900">
                      {recipient.awardee.name}
                    </p>
                    <p className="text-xs text-navy-500">
                      {formatBirthday(recipient.birthDate)} · {days} hari lagi
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {birthdayNotice && <NoticeBox notice={birthdayNotice} />}
        </div>
      )}

      {section === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-navy-50 px-3 py-1 font-semibold text-navy-700">
              {historyStats.total} total
            </span>
            <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-700">
              {historyStats.success} terkirim
            </span>
            <span className="rounded-full bg-gold-50 px-3 py-1 font-semibold text-gold-800">
              {historyStats.pending} menunggu
            </span>
            <span className="rounded-full bg-red-50 px-3 py-1 font-semibold text-red-700">
              {historyStats.error} gagal
            </span>
          </div>

          {historyError && (
            <NoticeBox notice={{ tone: 'error', message: historyError }} />
          )}
          {historyNote && (
            <NoticeBox notice={{ tone: 'info', message: historyNote }} />
          )}

          {!isFirebaseConfigured ? (
            <EmptyState message="Riwayat email memerlukan Firebase." />
          ) : historyLoading && mailItems.length === 0 ? (
            <p className="text-sm text-navy-500">Memuat riwayat email...</p>
          ) : mailItems.length === 0 ? (
            <EmptyState message="Belum ada email di antrean. Kirim informasi dana atau ucapan ulang tahun untuk memulai." />
          ) : (
            <div className="space-y-2">
              {mailItems.map((item) => {
                const badge = deliveryBadge(item.state);
                const canDelete =
                  item.state !== 'PROCESSING' && item.state !== 'PENDING';
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-navy-100 p-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-navy-900 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold-300">
                            {mailTypeLabel(item.meta.type)}
                          </span>
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="mt-1.5 truncate font-medium text-navy-900">
                          {item.subject || '(tanpa subjek)'}
                        </p>
                        <p className="truncate text-xs text-navy-500">
                          Kepada: {item.to} · {formatDateTime(item.createdAt)}
                        </p>
                        {item.meta.templateType && (
                          <p className="text-xs text-navy-500">
                            Template: {item.meta.templateType}
                          </p>
                        )}
                        {item.error && (
                          <p className="mt-1 text-xs text-red-600">
                            {item.error}
                          </p>
                        )}
                      </div>
                      {canDelete && (
                        <button
                          className={btnDanger}
                          onClick={() => void removeMailItem(item)}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Hapus
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
