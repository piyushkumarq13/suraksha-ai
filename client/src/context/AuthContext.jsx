import { createContext, useContext, useState, useCallback } from 'react';

/**
 * Auth context manages ONLY NGO and District Official sessions (JWT + role).
 * Citizen-facing pages never consult this — they are fully anonymous/open.
 */
const AuthContext = createContext(null);

const STORAGE_KEY = 'suraksha_session';

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readSession);

  const login = useCallback(({ token, role, name, ngoId, district }) => {
    const s = { token, role, name, ngoId, district };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    setSession(s);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider value={{ session, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}