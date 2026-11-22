export interface User {
  id: string;
  phoneNumber: string;
  role: string;
  districtId?: string | null;
  languagePref?: string;
  createdAt?: string;
}

export interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (token: string, user: User) => void;
  logout: () => void;
  isAuthenticated: boolean;
}