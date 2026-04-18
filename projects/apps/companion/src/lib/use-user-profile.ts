import { useEffect, useState } from 'react';
import type { AuthUser } from '@companion/shared';
import { getAuthUser } from './auth';

export type UserProfile = {
  name: string;
  photoUrl?: string;
  isAuthenticated: boolean;
};

export function useUserProfile() {
  const [profile, setProfile] = useState<UserProfile>({ name: 'Anonymous', isAuthenticated: false });

  useEffect(() => {
    getAuthUser().then((user: AuthUser | null) => {
      if (user) {
        const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username || 'User';
        setProfile({ name, photoUrl: user.photoUrl, isAuthenticated: true });
      }
    });
  }, []);

  const refresh = () => {
    getAuthUser().then((user: AuthUser | null) => {
      if (user) {
        const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username || 'User';
        setProfile({ name, photoUrl: user.photoUrl, isAuthenticated: true });
      } else {
        setProfile({ name: 'Anonymous', isAuthenticated: false });
      }
    });
  };

  return { profile, refresh };
}
