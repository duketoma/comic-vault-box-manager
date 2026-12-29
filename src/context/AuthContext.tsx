import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { auth, googleSignIn, logout } from '../services/auth';
import { fetchCurrentUserProfile, UserProfileResponse } from '../services/postgresService';

export interface AuthContextValue {
  firebaseUser: User | null;
  userProfile: UserProfileResponse;
  isLoading: boolean;
  isAuthenticated: boolean;
  authRequired: boolean;
  isAdmin: boolean;
  isVip: boolean;
  vipTier: 'free' | 'collector' | 'archivist';
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const GUEST_PROFILE: UserProfileResponse = {
  uid: 'guest',
  email: '',
  displayName: 'Guest (Not Signed In)',
  avatarUrl: null,
  role: 'user',
  vipTier: 'free',
  isBannedFromProposals: false,
  storageBytesUsed: 0,
  dailyUsage: {
    usageDate: new Date().toISOString().slice(0, 10),
    readsCount: 0,
    writesCount: 0,
  },
};

const AuthContext = createContext<AuthContextValue>({
  firebaseUser: null,
  userProfile: GUEST_PROFILE,
  isLoading: false,
  isAuthenticated: false,
  authRequired: false,
  isAdmin: false,
  isVip: false,
  vipTier: 'free',
  signInWithGoogle: async () => {},
  signOutUser: async () => {},
  refreshProfile: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileResponse>(GUEST_PROFILE);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [authRequired, setAuthRequired] = useState<boolean>(false);

  const refreshProfile = useCallback(async () => {
    try {
      const profile = await fetchCurrentUserProfile();
      if (profile && profile.uid) {
        setUserProfile(profile);
        setAuthRequired(false);
      }
    } catch (err: any) {
      if (err?.status === 401) {
        setUserProfile(GUEST_PROFILE);
        setAuthRequired(true);
      }
      // Otherwise (offline / network error), keep existing profile without elevating to admin
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      await refreshProfile();
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [refreshProfile]);

  const signInWithGoogle = useCallback(async () => {
    await googleSignIn();
    await refreshProfile();
  }, [refreshProfile]);

  const signOutUser = useCallback(async () => {
    await logout();
    await refreshProfile();
  }, [refreshProfile]);

  const isAdmin = userProfile.role === 'admin';
  const isVip =
    isAdmin || userProfile.vipTier === 'collector' || userProfile.vipTier === 'archivist';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userProfile,
        isLoading,
        isAuthenticated: Boolean(firebaseUser),
        authRequired,
        isAdmin,
        isVip,
        vipTier: userProfile.vipTier,
        signInWithGoogle,
        signOutUser,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
