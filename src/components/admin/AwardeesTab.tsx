import { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, RefreshCw, Save, Search, Trash2, X } from 'lucide-react';
import { useConfirm } from '@/components/admin/confirm';
import { useContent, type SaveResult } from '@/lib/contentContext';
import {
  EmptyState,
  Field,
  SaveStatus,
  SectionHeader,
  btnDanger,
  btnGhost,
  btnPrimary,
  inputClass,
} from '@/components/admin/ui';
import {
  awardeeStatus,
  formatBirthday,
  isValidEmail,
  parseBirthDate,
} from '@/lib/email';
import { isFirebaseConfigured, saveAwardeeContacts } from '@/lib/firebase';
import { useAwardeeContacts } from '@/lib/useAwardeeContacts';
import type { AwardeeContact, AwardeeProfile } from '@/types';

const rowAction =
  'grid h-8 w-8 place-items-center rounded-md border border-navy-200 text-navy-600 transition hover:bg-navy-50';

interface EditorState {
  profile: AwardeeProfile;
  email: string;
  birthDate: string;
}

export default function AwardeesTab() {
  const confirmDialog = useConfirm();
  const { awardees, provinces, saveAwardees } = useContent();
  const directory = useAwardeeContacts();
  const [form, setForm] = useState<AwardeeProfile[]>(awardees);
  const [draftContacts, setDraftContacts] = useState<Record<
    string,
    AwardeeContact
  > | null>(null);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('all');
  const [editing, setEditing] = useState<EditorState | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<SaveResult | null>(null);

  const contacts = draftContacts ?? directory.contacts;
  const isDirty =
    draftContacts !== null || removedIds.length > 0 || form !== awardees;

  useEffect(() => {
    setForm(awardees);
  }, [awardees]);

  const provinceName = useMemo(
    () => new Map(provinces.map((province) => [province.id, province.name])),
    [provinces],
  );

  const sampleCount = form.filter((item) => item.isSample).length;
  const activeCount = form.filter(
    (item) => !item.isSample && awardeeStatus(item) === 'active',
  ).length;
  const emailCount = form.filter((item) =>
    isValidEmail(contacts[item.id]?.email),
  ).length;

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return form.filter((item) => {
      if (provinceFilter !== 'all' && item.provinceId !== provinceFilter) {
        return false;
      }
      if (!keyword) return true;
      return [
        item.name,
        item.occupation,
        contacts[item.id]?.email ?? '',
        provinceName.get(item.provinceId) ?? '',
      ].some((value) => value.toLowerCase().includes(keyword));
    });
  }, [contacts, form, provinceFilter, provinceName, query]);

  const startAdd = () => {
    setFormError('');
    setEditing({
      profile: {
        id: crypto.randomUUID(),
        provinceId: provinces[0]?.id ?? '',
        name: '',
        occupation: '',
        photoUrl: '',
        status: 'active',
        isSample: false,
      },
      email: '',
      birthDate: '',
    });
  };

  const startEdit = (item: AwardeeProfile) => {
    setFormError('');
    const contact = contacts[item.id];
    setEditing({
      profile: {
        ...item,
        status: awardeeStatus(item),
        isSample: false,
      },
      email: contact?.email ?? '',
      birthDate: contact?.birthDate ?? '',
    });
  };

  const commitEditor = () => {
    if (!editing) return;

    const name = editing.profile.name.trim();
    const occupation = editing.profile.occupation.trim();
    const photoUrl = editing.profile.photoUrl.trim();
    const email = editing.email.trim();
    const birthDate = editing.birthDate.trim();

    if (!name || !occupation || !editing.profile.provinceId || !photoUrl) {
      setFormError('Nama, pekerjaan, provinsi, dan URL foto wajib diisi.');
      return;
    }
    if (email && !isValidEmail(email)) {
      setFormError('Format email awardee tidak valid.');
      return;
    }
    if (birthDate && !parseBirthDate(birthDate)) {
      setFormError('Tanggal lahir tidak valid.');
      return;
    }

    const cleaned: AwardeeProfile = {
      ...editing.profile,
      name,
      occupation,
      photoUrl,
      status: editing.profile.status ?? 'active',
      isSample: false,
    };

    setForm((prev) => {
      const exists = prev.some((item) => item.id === cleaned.id);
      return exists
        ? prev.map((item) => (item.id === cleaned.id ? cleaned : item))
        : [...prev, cleaned];
    });

    setDraftContacts((prev) => {
      const next = { ...(prev ?? directory.contacts) };
      if (email || birthDate) {
        next[cleaned.id] = {
          email,
          birthDate,
          updatedAt: new Date().toISOString(),
        };
      } else {
        delete next[cleaned.id];
      }
      return next;
    });

    if (!email && !birthDate && contacts[cleaned.id]) {
      setRemovedIds((prev) =>
        prev.includes(cleaned.id) ? prev : [...prev, cleaned.id],
      );
    } else {
      setRemovedIds((prev) => prev.filter((id) => id !== cleaned.id));
    }

    setEditing(null);
    setFormError('');
  };

  const removeProfile = async (item: AwardeeProfile) => {
    const approved = await confirmDialog({
      title: 'Hapus Profil Awardee',
      message: `Hapus profil ${item.name}? Kontak email dan tanggal lahirnya juga akan dihapus setelah disimpan.`,
      confirmLabel: 'Hapus',
      tone: 'danger',
    });
    if (!approved) return;

    if (contacts[item.id]) {
      setRemovedIds((prev) =>
        prev.includes(item.id) ? prev : [...prev, item.id],
      );
    }
    setDraftContacts((prev) => {
      const next = { ...(prev ?? directory.contacts) };
      delete next[item.id];
      return next;
    });
    setForm((prev) => prev.filter((profile) => profile.id !== item.id));
    if (editing?.profile.id === item.id) setEditing(null);
  };

  const clearSamples = async () => {
    if (sampleCount === 0) return;
    const approved = await confirmDialog({
      title: 'Hapus Profil Contoh',
      message: `Hapus ${sampleCount} profil contoh? Data resmi yang sudah ada tidak terhapus.`,
      confirmLabel: 'Hapus',
      tone: 'danger',
    });
    if (!approved) return;
    setForm((prev) => prev.filter((item) => !item.isSample));
  };

  const handleSave = async () => {
    if (editing) {
      setResult({
        ok: false,
        persisted: false,
        message:
          'Masih ada editor awardee yang terbuka. Klik "Terapkan ke Daftar" atau "Batal" terlebih dahulu, lalu simpan.',
      });
      return;
    }

    setSaving(true);
    setResult(null);

    const contentResult = await saveAwardees(form);

    const currentContacts = draftContacts ?? directory.contacts;
    const profileIds = new Set(form.map((item) => item.id));
    const contactsToSave: Record<string, AwardeeContact> = {};
    Object.entries(currentContacts).forEach(([id, contact]) => {
      if (profileIds.has(id)) contactsToSave[id] = contact;
    });
    const orphanIds = Object.keys(currentContacts).filter(
      (id) => !profileIds.has(id),
    );
    const removals = [...new Set([...removedIds, ...orphanIds])];
    const hasContactChanges = draftContacts !== null || removals.length > 0;

    if (!hasContactChanges) {
      setResult(contentResult);
      setSaving(false);
      return;
    }

    if (!isFirebaseConfigured) {
      directory.setLocalContacts(contactsToSave);
      setDraftContacts(null);
      setRemovedIds([]);
      setResult({
        ok: true,
        persisted: false,
        message:
          'Profil dan kontak awardee tersimpan di browser ini (mode lokal).',
      });
      setSaving(false);
      return;
    }

    const contactsSaved = await saveAwardeeContacts(
      contactsToSave,
      removals,
    );

    if (contactsSaved) {
      setDraftContacts(null);
      setRemovedIds([]);
      directory.setRemoteContacts(contactsToSave);
      setResult({
        ok: contentResult.ok,
        persisted: contentResult.persisted,
        message: contentResult.ok
          ? 'Profil awardee dan kontak (email/tanggal lahir) tersimpan ke Firebase.'
          : `Kontak awardee tersimpan ke Firebase, tetapi profil publik gagal disimpan. ${contentResult.message}`,
      });
      void directory.refresh();
    } else {
      setResult({
        ok: false,
        persisted: false,
        message: contentResult.ok
          ? 'Profil tersimpan, tetapi kontak awardee gagal disimpan ke Firebase. Periksa login dan aturan Firestore.'
          : 'Profil dan kontak awardee gagal disimpan. Periksa login dan aturan Firestore.',
      });
    }

    setSaving(false);
  };

  return (
    <div>
      <SectionHeader
        title="Data Awardee"
        desc="Profil publik untuk peta, plus email dan tanggal lahir privat untuk pengiriman email."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {sampleCount > 0 && (
              <button className={btnDanger} onClick={() => void clearSamples()}>
                <Trash2 className="h-3.5 w-3.5" /> Hapus Contoh
              </button>
            )}
            <button className={btnPrimary} onClick={startAdd}>
              <Plus className="h-4 w-4" /> Tambah Awardee
            </button>
          </div>
        }
      />

      {directory.error && (
        <div className="mb-4 flex flex-col gap-2 rounded-lg border border-gold-200 bg-gold-50 px-4 py-3 text-sm text-gold-800 sm:flex-row sm:items-center sm:justify-between">
          <p>{directory.error}</p>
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

      {editing && (
        <div className="mb-6 rounded-xl border border-navy-200 bg-navy-50/70 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-serif text-lg font-semibold text-navy-900">
                {form.some((item) => item.id === editing.profile.id)
                  ? 'Edit Awardee'
                  : 'Awardee Baru'}
              </h3>
              <p className="mt-1 text-xs text-navy-500">
                Email dan tanggal lahir disimpan di koleksi privat dan hanya
                dipakai untuk komunikasi admin.
              </p>
            </div>
            <button
              onClick={() => {
                setEditing(null);
                setFormError('');
              }}
              className={rowAction}
              aria-label="Tutup editor"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Nama">
              <input
                className={inputClass}
                value={editing.profile.name}
                maxLength={120}
                onChange={(event) =>
                  setEditing((prev) =>
                    prev
                      ? {
                          ...prev,
                          profile: { ...prev.profile, name: event.target.value },
                        }
                      : prev,
                  )
                }
                placeholder="Nama lengkap awardee"
              />
            </Field>
            <Field
              label="Email"
              hint="Dipakai untuk informasi dana dan ucapan ulang tahun."
            >
              <input
                type="email"
                className={inputClass}
                value={editing.email}
                maxLength={320}
                onChange={(event) =>
                  setEditing((prev) =>
                    prev ? { ...prev, email: event.target.value } : prev,
                  )
                }
                placeholder="awardee@contoh.id"
              />
            </Field>
            <Field label="Pekerjaan">
              <input
                className={inputClass}
                value={editing.profile.occupation}
                maxLength={120}
                onChange={(event) =>
                  setEditing((prev) =>
                    prev
                      ? {
                          ...prev,
                          profile: {
                            ...prev.profile,
                            occupation: event.target.value,
                          },
                        }
                      : prev,
                  )
                }
                placeholder="Contoh: Dosen, Peneliti, Software Engineer"
              />
            </Field>
            <Field label="Provinsi">
              <select
                className={inputClass}
                value={editing.profile.provinceId}
                onChange={(event) =>
                  setEditing((prev) =>
                    prev
                      ? {
                          ...prev,
                          profile: {
                            ...prev.profile,
                            provinceId: event.target.value,
                          },
                        }
                      : prev,
                  )
                }
              >
                {provinces.map((province) => (
                  <option key={province.id} value={province.id}>
                    {province.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Tanggal Lahir"
              hint="Tahun tidak ditampilkan publik; hanya bulan dan tanggal yang dipakai untuk ucapan."
            >
              <input
                type="date"
                className={inputClass}
                value={editing.birthDate}
                onChange={(event) =>
                  setEditing((prev) =>
                    prev ? { ...prev, birthDate: event.target.value } : prev,
                  )
                }
              />
            </Field>
            <Field label="Status">
              <select
                className={inputClass}
                value={editing.profile.status ?? 'active'}
                onChange={(event) =>
                  setEditing((prev) =>
                    prev
                      ? {
                          ...prev,
                          profile: {
                            ...prev.profile,
                            status: event.target.value as
                              | 'active'
                              | 'alumni',
                          },
                        }
                      : prev,
                  )
                }
              >
                <option value="active">Aktif</option>
                <option value="alumni">Alumni</option>
              </select>
            </Field>
            <div className="sm:col-span-2">
              <Field
                label="URL Foto"
                hint="Gunakan URL gambar publik (JPG/PNG) atau path lokal seperti /foto.jpg."
              >
                <div className="flex items-center gap-2">
                  <input
                    className={inputClass}
                    value={editing.profile.photoUrl}
                    maxLength={500}
                    onChange={(event) =>
                      setEditing((prev) =>
                        prev
                          ? {
                              ...prev,
                              profile: {
                                ...prev.profile,
                                photoUrl: event.target.value,
                              },
                            }
                          : prev,
                      )
                    }
                    placeholder="https://contoh.id/foto.jpg"
                  />
                  {editing.profile.photoUrl && (
                    <img
                      src={editing.profile.photoUrl}
                      alt="Pratinjau foto"
                      className="h-10 w-10 shrink-0 rounded-full border border-navy-200 bg-white object-cover"
                    />
                  )}
                </div>
              </Field>
            </div>
          </div>

          {formError && (
            <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button className={btnPrimary} onClick={commitEditor}>
              <Save className="h-4 w-4" /> Terapkan ke Daftar
            </button>
            <button
              className={btnGhost}
              onClick={() => {
                setEditing(null);
                setFormError('');
              }}
            >
              Batal
            </button>
            <span className="text-xs text-navy-500">
              Setelah diterapkan, klik <strong>Simpan Perubahan</strong> di
              bagian bawah untuk menyimpan ke Firebase.
            </span>
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
          <input
            className={`${inputClass} pl-10`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari nama, email, pekerjaan, atau provinsi..."
          />
        </div>
        <select
          className={`${inputClass} sm:w-64`}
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

      {form.length === 0 ? (
        <EmptyState message="Belum ada data awardee. Klik Tambah Awardee untuk memulai." />
      ) : filtered.length === 0 ? (
        <EmptyState message="Tidak ada awardee yang cocok dengan pencarian." />
      ) : (
        <div className="max-h-[560px] overflow-auto rounded-xl border border-navy-100">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="sticky top-0 z-10 bg-navy-50">
              <tr className="text-left text-navy-600">
                <th className="w-16 px-3 py-2 font-medium">Foto</th>
                <th className="px-3 py-2 font-medium">Awardee</th>
                <th className="px-3 py-2 font-medium">Provinsi</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="w-24 px-3 py-2 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const contact = contacts[item.id];
                const status = awardeeStatus(item);
                return (
                  <tr key={item.id} className="border-t border-navy-50">
                    <td className="px-3 py-2">
                      <img
                        src={item.photoUrl}
                        alt={`Foto ${item.name}`}
                        loading="lazy"
                        className="h-10 w-10 rounded-full border border-navy-100 bg-navy-50 object-cover"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-navy-900">
                          {item.name}
                        </span>
                        {item.isSample && (
                          <span className="rounded-full bg-gold-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold-700">
                            Contoh
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-navy-500">{item.occupation}</p>
                      <p className="mt-0.5 text-xs text-navy-500">
                        {contact?.email || 'Email belum diisi'}
                        {' · '}
                        {contact?.birthDate
                          ? `Ulang tahun ${formatBirthday(contact.birthDate)}`
                          : 'Ulang tahun belum diisi'}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-navy-600">
                      {provinceName.get(item.provinceId) ?? item.provinceId}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          status === 'active'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-navy-100 text-navy-700'
                        }`}
                      >
                        {status === 'active' ? 'Aktif' : 'Alumni'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-1.5">
                        <button
                          className={rowAction}
                          onClick={() => startEdit(item)}
                          title="Edit awardee"
                          aria-label={`Edit ${item.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          className={`${rowAction} border-red-200 text-red-600 hover:bg-red-50`}
                          onClick={() => void removeProfile(item)}
                          title="Hapus awardee"
                          aria-label={`Hapus ${item.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button className={btnPrimary} onClick={handleSave} disabled={saving}>
          <Save className="h-4 w-4" />
          {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
        </button>
        {isDirty && (
          <span className="rounded-full bg-gold-100 px-2.5 py-1 text-xs font-semibold text-gold-800">
            Perubahan belum disimpan
          </span>
        )}
        <p className="text-xs text-navy-500">
          {form.length} profil · {activeCount} aktif · {emailCount} punya email ·{' '}
          {sampleCount} contoh · menampilkan {filtered.length}
          {directory.loading ? ' · memuat kontak...' : ''}
        </p>
      </div>

      <SaveStatus result={result} />
    </div>
  );
}
