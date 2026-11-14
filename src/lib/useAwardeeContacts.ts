import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchAwardeeContacts, isFirebaseConfigured } from '@/lib/firebase';
import { useLocalStorage } from '@/lib/useLocalStorage';
import type { AwardeeContact } from '@/types';

export const AWARDEE_CONTACTS_STORAGE_KEY = 'lpdp_awardee_contacts';

export function useAwardeeContacts() {
  const [localContacts, setLocalContacts] = useLocalStorage<
    Record<string, AwardeeContact>
  >(AWARDEE_CONTACTS_STORAGE_KEY, {});
  const [remoteContacts, setRemoteContacts] = useState<Record<
    string,
    AwardeeContact
  > | null>(null);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const contacts = await fetchAwardeeContacts();
    if (contacts === null) {
      setError(
        'Gagal memuat kontak awardee dari Firebase. Pastikan login admin dan aturan Firestore sudah diterapkan.',
      );
    } else {
      setError('');
      setRemoteContacts(contacts);
      setLocalContacts(contacts);
    }
    setLoading(false);
  }, [setLocalContacts]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const contacts = useMemo(
    () =>
      isFirebaseConfigured
        ? remoteContacts ?? localContacts
        : localContacts,
    [localContacts, remoteContacts],
  );

  return {
    contacts,
    loading,
    error,
    refresh,
    setLocalContacts,
    setRemoteContacts,
  };
}
