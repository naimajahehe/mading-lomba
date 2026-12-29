import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AuthService } from '../services/authService';
import { UserService } from '../services/userService';
import { BookmarkService } from '../services/bookmarkService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savedIds, setSavedIds] = useState(new Set());
  const [savedItems, setSavedItems] = useState([]);
  const [savedLoading, setSavedLoading] = useState(false);

  const loadUser = useCallback(async () => {
    const token = localStorage.getItem('accessToken');
    const refreshToken = localStorage.getItem('refreshToken');
    if (!token && !refreshToken) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      // Jika accessToken expired tapi refreshToken masih valid, interceptor api.js otomatis me-refresh.
      const me = await UserService.getMe();
      setUser(me);
    } catch {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  // Dengarkan event auth:expired dari api.js jika refresh token juga gagal/kedaluwarsa
  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      setSavedIds(new Set());
      setSavedItems([]);
    };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  const loadSaved = useCallback(async () => {
    const token = localStorage.getItem('accessToken');
    if (!token) {
      setSavedIds(new Set());
      setSavedItems([]);
      return;
    }
    setSavedLoading(true);
    try {
      const saved = await BookmarkService.getMine();
      setSavedItems(saved);
      setSavedIds(new Set(saved.map((c) => c.id)));
    } catch {
      // non-critical — biarkan state sebelumnya
    } finally {
      setSavedLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) loadSaved();
    else {
      setSavedIds(new Set());
      setSavedItems([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const toggleSave = useCallback(async (competitionId) => {
    const wasSaved = savedIds.has(competitionId);
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (wasSaved) next.delete(competitionId);
      else next.add(competitionId);
      return next;
    });
    if (wasSaved) {
      setSavedItems((prev) => prev.filter((c) => c.id !== competitionId));
    }
    try {
      if (wasSaved) await BookmarkService.remove(competitionId);
      else {
        await BookmarkService.save(competitionId);
        // Sinkronkan daftar penuh tersimpan di latar belakang agar TersimpanPage selalu segar
        loadSaved();
      }
    } catch (e) {
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (wasSaved) next.add(competitionId);
        else next.delete(competitionId);
        return next;
      });
      loadSaved();
      throw e;
    }
  }, [savedIds, loadSaved]);

  const login = useCallback(async (username, password) => {
    const data = await AuthService.login(username, password);
    localStorage.setItem('accessToken', data.accessToken);
    localStorage.setItem('refreshToken', data.refreshToken);
    await loadUser();
    return data;
  }, [loadUser]);

  const loginWithGoogle = useCallback(async (idToken) => {
    const data = await AuthService.googleLogin(idToken);
    localStorage.setItem('accessToken', data.accessToken);
    localStorage.setItem('refreshToken', data.refreshToken);
    await loadUser();
    return data;
  }, [loadUser]);

  const logout = useCallback(async () => {
    const refreshToken = localStorage.getItem('refreshToken');
    try {
      if (refreshToken) await AuthService.logout(refreshToken);
    } catch {
      // ignore — clear local session regardless
    }
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    setUser(null);
    setSavedIds(new Set());
    setSavedItems([]);
  }, []);

  const role = user ? user.role : 'tamu';
  const value = {
    user,
    role,
    loading,
    isLoggedIn: !!user,
    isGuest: !user,
    isAdmin: role === 'admin',
    login,
    loginWithGoogle,
    logout,
    refreshUser: loadUser,
    savedIds,
    savedItems,
    savedLoading,
    toggleSave,
    refreshSaved: loadSaved,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
