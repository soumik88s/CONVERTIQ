import { doc, getDoc, serverTimestamp, setDoc, updateDoc, type Timestamp } from 'firebase/firestore';
import { PLATFORM_CONFIG } from '../config/platform';
import type { ThemeMode } from '../types/conversion';
import { db, handleFirestoreError, OperationType } from './firebase';

export type VerifiedVoiceId = (typeof PLATFORM_CONFIG.verifiedTtsVoices)[number]['id'];

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  preferredTheme: ThemeMode;
  defaultLanguage: string;
  defaultTtsVoice: VerifiedVoiceId;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

const ALLOWED_THEMES = new Set<string>(['light', 'dark']);
const ALLOWED_LANGUAGES = new Set<string>(PLATFORM_CONFIG.conversionLanguages.map((l) => l.code));
const ALLOWED_VOICES = new Set<string>(PLATFORM_CONFIG.verifiedTtsVoices.map((v) => v.id));

function sanitizeDisplayName(name: string | null | undefined, email: string): string {
  const candidate = (name || email.split('@')[0] || 'CONVERTIQ User').trim();
  const bounded = candidate.slice(0, 100);
  if (bounded.length >= 2) return bounded;
  return 'CONVERTIQ User';
}

function sanitizeEmail(email: string | null | undefined): string {
  const trimmed = (email || '').trim().slice(0, 254);
  return trimmed.length >= 5 ? trimmed : 'user@convertiq.local';
}

export async function fetchUserProfile(uid: string): Promise<UserProfileRecord | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) {
      return null;
    }
    const data = snap.data() as Partial<UserProfileRecord>;
    return {
      uid: typeof data.uid === 'string' ? data.uid : uid,
      displayName: typeof data.displayName === 'string' ? data.displayName : 'CONVERTIQ User',
      email: typeof data.email === 'string' ? data.email : '',
      preferredTheme:
        typeof data.preferredTheme === 'string' && ALLOWED_THEMES.has(data.preferredTheme)
          ? (data.preferredTheme as ThemeMode)
          : 'light',
      defaultLanguage:
        typeof data.defaultLanguage === 'string' && ALLOWED_LANGUAGES.has(data.defaultLanguage)
          ? data.defaultLanguage
          : 'auto',
      defaultTtsVoice:
        typeof data.defaultTtsVoice === 'string' && ALLOWED_VOICES.has(data.defaultTtsVoice)
          ? (data.defaultTtsVoice as VerifiedVoiceId)
          : 'Kore',
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureUserProfile(params: {
  uid: string;
  displayName: string | null | undefined;
  email: string | null | undefined;
  emailVerified: boolean;
  preferredTheme: ThemeMode;
}): Promise<UserProfileRecord | null> {
  const existing = await fetchUserProfile(params.uid);
  if (existing) {
    return existing;
  }

  // Firestore rules require verified email for writes
  if (!params.emailVerified) {
    return null;
  }

  const path = `users/${params.uid}`;
  const cleanName = sanitizeDisplayName(params.displayName, params.email || '');
  const cleanEmail = sanitizeEmail(params.email);
  const safeTheme: ThemeMode = ALLOWED_THEMES.has(params.preferredTheme)
    ? params.preferredTheme
    : 'light';

  try {
    await setDoc(doc(db, 'users', params.uid), {
      uid: params.uid,
      displayName: cleanName,
      email: cleanEmail,
      preferredTheme: safeTheme,
      defaultLanguage: 'auto',
      defaultTtsVoice: 'Kore',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return await fetchUserProfile(params.uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserProfileSettings(params: {
  uid: string;
  displayName: string;
  email: string;
  preferredTheme: ThemeMode;
  defaultLanguage: string;
  defaultTtsVoice: VerifiedVoiceId;
}): Promise<UserProfileRecord | null> {
  const path = `users/${params.uid}`;
  const cleanName = sanitizeDisplayName(params.displayName, params.email);
  const cleanEmail = sanitizeEmail(params.email);
  const safeTheme: ThemeMode = ALLOWED_THEMES.has(params.preferredTheme)
    ? params.preferredTheme
    : 'light';
  const safeLanguage = ALLOWED_LANGUAGES.has(params.defaultLanguage)
    ? params.defaultLanguage
    : 'auto';
  const safeVoice: VerifiedVoiceId = ALLOWED_VOICES.has(params.defaultTtsVoice)
    ? params.defaultTtsVoice
    : 'Kore';

  try {
    await updateDoc(doc(db, 'users', params.uid), {
      displayName: cleanName,
      email: cleanEmail,
      preferredTheme: safeTheme,
      defaultLanguage: safeLanguage,
      defaultTtsVoice: safeVoice,
      updatedAt: serverTimestamp(),
    });
    return await fetchUserProfile(params.uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
