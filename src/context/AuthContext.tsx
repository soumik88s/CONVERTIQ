import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  changeServerPassword,
  clearServerSession,
  establishServerSession,
  fetchServerSession,
  loginWithServer,
  registerWithServer,
  requestPasswordReset,
  requestServerEmailVerification,
  updateServerProfile,
  type ForgotPasswordResponse,
  type ServerSessionUserInfo,
  type VerificationRequestResponse,
} from '../services/authClient';
import { auth, googleProvider, isGoogleAuthConfigured } from '../services/firebase';
import type { UserProfileRecord, VerifiedVoiceId } from '../services/userProfile';
import type { ThemeMode } from '../types/conversion';

export interface AuthSessionUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  provider: string;
  role: 'user' | 'admin';
  accountStatus: 'active' | 'suspended' | 'disabled';
  providerData: Array<{ providerId: string }>;
}

interface AuthContextValue {
  authReady: boolean;
  user: AuthSessionUser | null;
  profile: UserProfileRecord | null;
  serverSession: ServerSessionUserInfo | null;
  googleAuthEnabled: boolean;
  signUpWithEmail: (params: {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
    preferredTheme: ThemeMode;
  }) => Promise<void>;
  loginWithEmail: (params: {
    email: string;
    password: string;
    preferredTheme: ThemeMode;
  }) => Promise<void>;
  loginWithGoogle: (preferredTheme: ThemeMode) => Promise<void>;
  logout: () => Promise<void>;
  sendResetEmail: (email: string) => Promise<ForgotPasswordResponse>;
  resendVerificationEmail: () => Promise<VerificationRequestResponse | void>;
  refreshUserProfile: (preferredTheme: ThemeMode) => Promise<void>;
  saveAccountSettings: (params: {
    displayName: string;
    preferredTheme: ThemeMode;
    defaultLanguage: string;
    defaultTtsVoice: VerifiedVoiceId;
  }) => Promise<void>;
  changePassword: (params: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function toFirebaseSessionUser(firebaseUser: User, role: 'user' | 'admin' = 'user'): AuthSessionUser {
  const providerId = firebaseUser.providerData?.[0]?.providerId || 'google.com';
  return {
    uid: firebaseUser.uid,
    email: firebaseUser.email || '',
    displayName: firebaseUser.displayName || firebaseUser.email || 'CONVERTIQ User',
    emailVerified: firebaseUser.emailVerified,
    provider: providerId,
    role,
    accountStatus: 'active',
    providerData: firebaseUser.providerData.map((p) => ({ providerId: p.providerId })),
  };
}

function toServerAuthUser(sessionUser: ServerSessionUserInfo): AuthSessionUser {
  return {
    uid: sessionUser.uid,
    email: sessionUser.email,
    displayName: sessionUser.name,
    emailVerified: sessionUser.emailVerified,
    provider: sessionUser.provider,
    role: sessionUser.role === 'admin' ? 'admin' : 'user',
    accountStatus: sessionUser.accountStatus ?? 'active',
    providerData: [{ providerId: sessionUser.provider }],
  };
}

function toServerProfileRecord(sessionUser: ServerSessionUserInfo): UserProfileRecord {
  return {
    uid: sessionUser.uid,
    displayName: sessionUser.name,
    email: sessionUser.email,
    preferredTheme: sessionUser.preferredTheme === 'dark' ? 'dark' : 'light',
    defaultLanguage: sessionUser.defaultLanguage || 'auto',
    defaultTtsVoice: (sessionUser.defaultTtsVoice as VerifiedVoiceId) || 'Kore',
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AuthSessionUser | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [serverSession, setServerSession] = useState<ServerSessionUserInfo | null>(null);

  const applyServerSession = useCallback((sessionUser: ServerSessionUserInfo) => {
    setUser(toServerAuthUser(sessionUser));
    setServerSession(sessionUser);
    setProfile(toServerProfileRecord(sessionUser));
  }, []);

  const syncFirebaseSessionAndProfile = useCallback(
    async (firebaseUser: User) => {
      try {
        const idToken = await firebaseUser.getIdToken();
        const sessionUser = await establishServerSession(idToken);
        applyServerSession(sessionUser);
      } catch {
        const existing = await fetchServerSession();
        if (existing) {
          applyServerSession(existing);
        } else {
          setUser(toFirebaseSessionUser(firebaseUser));
          setServerSession(null);
          setProfile(null);
        }
      }
    },
    [applyServerSession]
  );

  useEffect(() => {
    let mounted = true;
    let initialFirebaseResolved = false;
    let resolveInitialFirebase: ((u: User | null) => void) | null = null;
    const initialFirebasePromise = new Promise<User | null>((resolve) => {
      resolveInitialFirebase = resolve;
    });

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!mounted) return;
      if (!initialFirebaseResolved) {
        initialFirebaseResolved = true;
        resolveInitialFirebase?.(firebaseUser);
        return;
      }

      if (firebaseUser) {
        await syncFirebaseSessionAndProfile(firebaseUser);
      } else {
        setUser((prev) => {
          if (prev?.provider === 'password') {
            return prev;
          }
          setProfile(null);
          setServerSession(null);
          return null;
        });
      }
    });

    Promise.all([initialFirebasePromise, fetchServerSession()]).then(
      async ([firebaseUser, existingServerSession]) => {
        if (!mounted) return;
        if (existingServerSession) {
          applyServerSession(existingServerSession);
        } else if (firebaseUser) {
          await syncFirebaseSessionAndProfile(firebaseUser);
        } else {
          setUser(null);
          setProfile(null);
          setServerSession(null);
        }

        if (mounted) {
          setAuthReady(true);
        }
      }
    );

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [applyServerSession, syncFirebaseSessionAndProfile]);

  const signUpWithEmail = useCallback(
    async (params: {
      name: string;
      email: string;
      password: string;
      confirmPassword: string;
      preferredTheme: ThemeMode;
    }) => {
      const sessionUser = await registerWithServer({
        name: params.name,
        email: params.email,
        password: params.password,
        confirmPassword: params.confirmPassword,
        preferredTheme: params.preferredTheme,
      });
      applyServerSession(sessionUser);
    },
    [applyServerSession]
  );

  const loginWithEmail = useCallback(
    async (params: { email: string; password: string; preferredTheme: ThemeMode }) => {
      const sessionUser = await loginWithServer({
        email: params.email,
        password: params.password,
      });
      applyServerSession(sessionUser);
    },
    [applyServerSession]
  );

  const loginWithGoogle = useCallback(
    async (_preferredTheme: ThemeMode) => {
      if (!isGoogleAuthConfigured) {
        throw new Error('Google Sign-In is not configured for this application.');
      }
      const credential = await signInWithPopup(auth, googleProvider);
      await syncFirebaseSessionAndProfile(credential.user);
    },
    [syncFirebaseSessionAndProfile]
  );

  const logout = useCallback(async () => {
    await Promise.allSettled([clearServerSession(), signOut(auth)]);
    setUser(null);
    setProfile(null);
    setServerSession(null);
  }, []);

  const sendResetEmail = useCallback(async (email: string) => {
    return requestPasswordReset(email);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (auth.currentUser && user?.provider !== 'password') {
      await sendEmailVerification(auth.currentUser);
      return;
    }
    return requestServerEmailVerification();
  }, [user?.provider]);

  const refreshUserProfile = useCallback(
    async (_preferredTheme: ThemeMode) => {
      if (auth.currentUser && user?.provider !== 'password') {
        await auth.currentUser.reload();
        await syncFirebaseSessionAndProfile(auth.currentUser);
        return;
      }

      const existing = await fetchServerSession();
      if (existing) {
        applyServerSession(existing);
      } else {
        setUser(null);
        setProfile(null);
        setServerSession(null);
      }
    },
    [applyServerSession, syncFirebaseSessionAndProfile, user?.provider]
  );

  const saveAccountSettings = useCallback(
    async (params: {
      displayName: string;
      preferredTheme: ThemeMode;
      defaultLanguage: string;
      defaultTtsVoice: VerifiedVoiceId;
    }) => {
      if (!user) {
        throw new Error('You must be signed in to update account settings.');
      }

      if (auth.currentUser && user.provider !== 'password') {
        const trimmedName = params.displayName.trim();
        if (trimmedName !== (auth.currentUser.displayName || '')) {
          await updateProfile(auth.currentUser, { displayName: trimmedName }).catch(() => undefined);
        }
      }

      const updatedUser = await updateServerProfile(params);
      applyServerSession(updatedUser);
    },
    [applyServerSession, user]
  );

  const changePassword = useCallback(
    async (params: { currentPassword: string; newPassword: string; confirmPassword: string }) => {
      if (!user) {
        throw new Error('You must be signed in to change your password.');
      }

      if (user.provider === 'password') {
        await changeServerPassword(params);
        const refreshed = await fetchServerSession();
        if (refreshed) {
          applyServerSession(refreshed);
        }
        return;
      }

      const current = auth.currentUser;
      if (!current || !current.email) {
        throw new Error('Password changes apply only to email/password accounts.');
      }

      const credential = EmailAuthProvider.credential(current.email, params.currentPassword);
      await reauthenticateWithCredential(current, credential);
      await updatePassword(current, params.newPassword);
    },
    [applyServerSession, user]
  );

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        profile,
        serverSession,
        googleAuthEnabled: isGoogleAuthConfigured,
        signUpWithEmail,
        loginWithEmail,
        loginWithGoogle,
        logout,
        sendResetEmail,
        resendVerificationEmail,
        refreshUserProfile,
        saveAccountSettings,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
