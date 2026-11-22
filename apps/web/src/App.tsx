import {
  BrowserRouter as Router,
  Routes,
  Route,
  Link,
  Navigate,
} from 'react-router-dom';

import { useEffect, useState } from 'react';

import { LegalSources } from './pages/LegalSources';
import { Dashboard } from './pages/Dashboard';
import { Rights } from './pages/Rights';
import { Documents } from './pages/Documents';
import { LawBot } from './pages/LawBot';
import { Login } from './pages/Login';
import { Signup } from './pages/Signup';
import { RegisterCase } from './pages/RegisterCase';
import { Review } from './pages/Review';
import { Cases } from './pages/Cases';

import { LanguageProvider } from './context/LanguageContext';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/useAuth';
import { useLanguage } from './context/useLanguage';

import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';

import { fetchApi } from './utils/api';

// --------------------------------------------------
// Landing Page
// --------------------------------------------------

const Landing = () => {
  const { isAuthenticated, user } = useAuth();

  const { lang, setLang, t } = useLanguage();

  if (isAuthenticated) {
    return (
      <Navigate
        to={user?.role === 'LEGAL_REVIEWER' ? '/dashboard' : '/dashboard'}
        replace
      />
    );
  }

  return (
    <div className="relative flex flex-col items-center justify-center min-h-screen p-4 text-center">

      <button
        onClick={() => setLang(lang === 'ta' ? 'en' : 'ta')}
        className="absolute top-4 right-4 bg-primary text-white px-4 py-2 rounded-md"
      >
        {lang === 'ta' ? 'English' : 'தமிழ்'}
      </button>

      <h1 className="text-3xl font-bold text-primary mb-4">
        {t('app.title')}
      </h1>

      <p className="text-lg text-text-secondary mb-8 max-w-md">
        {t('app.subtitle')}
      </p>

      <div className="flex flex-col sm:flex-row gap-4">

        <Link to="/register" className="btn-primary">
          {lang === 'ta' ? 'வழக்கைப் பதிவு செய்' : 'Register Case'}
        </Link>

        <Link to="/login" className="btn-secondary">
          {t('actions.login')}
        </Link>

      </div>
    </div>
  );
};

// --------------------------------------------------
// Legal Reviewer Dashboard
// --------------------------------------------------

const ReviewerDashboard = () => {
  const { lang } = useLanguage();

  const isTamil = lang === 'ta';

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">

      <div>
        <h1 className="text-2xl font-bold text-primary">
          {isTamil
            ? 'சட்ட ஆய்வாளர் டாஷ்போர்டு'
            : 'Legal Reviewer Dashboard'}
        </h1>

        <p className="text-text-secondary mt-2">
          {isTamil
            ? 'சட்ட ஆதாரங்களை ஆய்வு செய்து அவற்றின் ஒப்புதல் செயல்முறையை நிர்வகிக்கவும்.'
            : 'Review legal sources and manage the legal approval workflow.'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

        <Link
          to="/legal-sources"
          className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm hover:shadow-md transition-shadow"
        >
          <h2 className="text-lg font-semibold text-primary">
            {isTamil ? 'சட்ட ஆதாரப் பதிவேடு' : 'Legal Source Registry'}
          </h2>

          <p className="text-sm text-text-secondary mt-2">
            {isTamil
              ? 'சமர்ப்பிக்கப்பட்ட சட்ட ஆதாரங்களை ஆய்வு செய்து ஒப்புதல் அல்லது நிராகரிப்பு செய்யவும்.'
              : 'Review submitted legal sources and approve or reject them.'}
          </p>

          <p className="text-primary font-medium mt-4">
            {isTamil ? 'திறக்கவும் →' : 'Open Legal Sources →'}
          </p>
        </Link>

      </div>
    </div>
  );
};

// --------------------------------------------------
// Dashboard Router
// --------------------------------------------------

const DashboardRouter = () => {
  const { user } = useAuth();

  if (user?.role === 'LEGAL_REVIEWER') {
    return <ReviewerDashboard />;
  }

  return <Dashboard />;
};

// --------------------------------------------------
// Profile Page
// --------------------------------------------------

const Profile = () => {
  const { user } = useAuth();

  const { lang, setLang } = useLanguage();

  const isTamil = lang === 'ta';

  const [profile, setProfile] = useState<any>(null);
  const [districtId, setDistrictId] = useState('');
  const [languagePref, setLanguagePref] = useState<'ta' | 'en'>(lang);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      try {
        const data = await fetchApi('/profile');

        if (!active) return;

        setProfile(data.user);
        setDistrictId(data.user.districtId || '');
        setLanguagePref(data.user.languagePref || 'ta');
      } catch (err: any) {
        if (active) {
          setError(err.message || 'Unable to load profile');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    if (user) loadProfile();

    return () => {
      active = false;
    };
  }, [user]);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const handleSave = async () => {
    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const data = await fetchApi('/profile', {
        method: 'PUT',
        body: JSON.stringify({
          districtId: districtId.trim() || null,
          languagePref,
        }),
      });

      setProfile(data.user);
      setDistrictId(data.user.districtId || '');
      setLanguagePref(data.user.languagePref);

      setLang(data.user.languagePref);
      setEditing(false);

      setSuccess(
        isTamil
          ? 'சுயவிவரம் வெற்றிகரமாக புதுப்பிக்கப்பட்டது'
          : 'Profile updated successfully'
      );
    } catch (err: any) {
      setError(err.message || 'Unable to update profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-text-secondary">
        {isTamil ? 'ஏற்றுகிறது...' : 'Loading profile...'}
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">

      <div>
        <h1 className="text-2xl font-bold text-primary">
          {isTamil ? 'எனது சுயவிவரம்' : 'My Profile'}
        </h1>

        <p className="text-text-secondary mt-1">
          {isTamil
            ? 'உங்கள் கணக்கு விவரங்கள்'
            : 'View your account information.'}
        </p>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">

        <div className="flex items-center gap-4 mb-6">
          <div className="w-16 h-16 rounded-full bg-blue-100 text-primary flex items-center justify-center text-2xl font-bold">
            {user.phoneNumber.slice(-1)}
          </div>

          <div>
            <h2 className="text-lg font-bold text-text-primary">
              {isTamil ? 'கணக்கு விவரங்கள்' : 'Account Information'}
            </h2>

            <p className="text-sm text-text-secondary">
              {isTamil
                ? 'சரிபார்க்கப்பட்ட பயனர் கணக்கு'
                : 'Authenticated user account'}
            </p>
          </div>
        </div>

        {error && (
          <p className="text-sm text-red-600 mb-4">{error}</p>
        )}

        {success && (
          <p className="text-sm text-green-700 mb-4">{success}</p>
        )}

        <div className="space-y-5">

          <div>
            <p className="text-sm text-text-secondary">
              {isTamil ? 'பயனர் ID' : 'User ID'}
            </p>

            <p className="font-medium text-text-primary break-all">
              {profile?.id || user.id}
            </p>
          </div>

          <div>
            <p className="text-sm text-text-secondary">
              {isTamil ? 'தொலைபேசி எண்' : 'Phone Number'}
            </p>

            <p className="font-medium text-text-primary">
              {profile?.phoneNumber || user.phoneNumber}
            </p>
          </div>

          <div>
            <p className="text-sm text-text-secondary">
              {isTamil ? 'கணக்கு வகை' : 'Account Role'}
            </p>

            <p className="font-medium text-text-primary">
              {profile?.role || user.role}
            </p>
          </div>

          <div>
            <p className="text-sm text-text-secondary">
              {isTamil ? 'மாவட்ட ID' : 'District ID'}
            </p>

            {editing ? (
              <input
                value={districtId}
                onChange={(e) => setDistrictId(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-2 mt-1"
                placeholder={isTamil ? 'மாவட்ட ID' : 'Enter district ID'}
              />
            ) : (
              <p className="font-medium text-text-primary">
                {profile?.districtId ||
                  (isTamil ? 'குறிப்பிடப்படவில்லை' : 'Not provided')}
              </p>
            )}
          </div>

          <div>
            <p className="text-sm text-text-secondary">
              {isTamil ? 'விருப்ப மொழி' : 'Preferred Language'}
            </p>

            {editing ? (
              <select
                value={languagePref}
                onChange={(e) =>
                  setLanguagePref(e.target.value as 'ta' | 'en')
                }
                className="w-full border border-gray-300 rounded-lg p-2 mt-1 bg-white"
              >
                <option value="ta">தமிழ் (Tamil)</option>
                <option value="en">English</option>
              </select>
            ) : (
              <p className="font-medium text-text-primary">
                {profile?.languagePref === 'ta' ? 'தமிழ்' : 'English'}
              </p>
            )}
          </div>

          <div>
            <p className="text-sm text-text-secondary">
              {isTamil ? 'கணக்கு உருவாக்கப்பட்ட தேதி' : 'Account Created'}
            </p>

            <p className="font-medium text-text-primary">
              {profile?.createdAt
                ? new Date(profile.createdAt).toLocaleDateString()
                : '—'}
            </p>
          </div>

        </div>

        <div className="flex gap-3 mt-6">

          {!editing ? (
            <button
              type="button"
              onClick={() => {
                setError('');
                setSuccess('');
                setEditing(true);
              }}
              className="btn-primary"
            >
              {isTamil ? 'திருத்து' : 'Edit Profile'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="btn-primary disabled:opacity-50"
              >
                {saving
                  ? (isTamil ? 'சேமிக்கிறது...' : 'Saving...')
                  : (isTamil ? 'சேமி' : 'Save Changes')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setDistrictId(profile?.districtId || '');
                  setLanguagePref(profile?.languagePref || 'ta');
                  setEditing(false);
                  setError('');
                }}
                disabled={saving}
                className="border border-gray-300 rounded-lg px-4 py-2"
              >
                {isTamil ? 'ரத்து செய்' : 'Cancel'}
              </button>
            </>
          )}

        </div>
      </div>
    </div>
  );
};

// --------------------------------------------------
// Settings Page
// --------------------------------------------------

const Settings = () => {
  const { lang, setLang } = useLanguage();
  const { user, logout } = useAuth();

  const isTamil = lang === 'ta';

  return (
    <div className="max-w-3xl mx-auto p-6">

      <h1 className="text-2xl font-bold text-primary mb-2">
        {isTamil ? 'அமைப்புகள்' : 'Settings'}
      </h1>

      <p className="text-text-secondary mb-6">
        {isTamil
          ? 'உங்கள் கணக்கு மற்றும் பயன்பாட்டு விருப்பங்களை நிர்வகிக்கவும்.'
          : 'Manage your account and application preferences.'}
      </p>

      <div className="bg-white border rounded-xl p-5 mb-5">

        <h2 className="font-semibold text-lg mb-4">
          {isTamil ? 'மொழி விருப்பம்' : 'Language Preference'}
        </h2>

        <p className="text-sm text-text-secondary mb-4">
          {isTamil
            ? 'பயன்பாட்டு மொழியைத் தேர்ந்தெடுக்கவும்.'
            : 'Choose your application language.'}
        </p>

        <div className="flex gap-3">

          <button
            onClick={() => setLang('en')}
            aria-pressed={lang === 'en'}
            className={`px-5 py-2 rounded-lg border ${
              lang === 'en' ? 'bg-primary text-white' : 'bg-white'
            }`}
          >
            English
          </button>

          <button
            onClick={() => setLang('ta')}
            aria-pressed={lang === 'ta'}
            className={`px-5 py-2 rounded-lg border ${
              lang === 'ta' ? 'bg-primary text-white' : 'bg-white'
            }`}
          >
            தமிழ்
          </button>

        </div>
      </div>

      <div className="bg-white border rounded-xl p-5 mb-5">

        <h2 className="font-semibold text-lg mb-4">
          {isTamil ? 'கணக்கு விவரங்கள்' : 'Account Details'}
        </h2>

        <p className="text-sm text-text-secondary">
          {isTamil ? 'தொலைபேசி எண்' : 'Phone Number'}
        </p>

        <p className="font-medium mb-3">
          {user?.phoneNumber || 'N/A'}
        </p>

        <p className="text-sm text-text-secondary">
          {isTamil ? 'கணக்கு வகை' : 'Account Role'}
        </p>

        <p className="font-medium">
          {user?.role || 'N/A'}
        </p>

      </div>

      <button
        onClick={logout}
        className="bg-red-600 text-white px-5 py-3 rounded-lg hover:bg-red-700"
      >
        {isTamil ? 'வெளியேறு' : 'Logout'}
      </button>

    </div>
  );
};

// --------------------------------------------------
// Main App
// --------------------------------------------------

function App() {
  return (
    <Router>
      <AuthProvider>
        <LanguageProvider>
          <Routes>

            {/* Public Routes */}

            <Route path="/" element={<Landing />} />

            <Route path="/login" element={<Login />} />

            <Route path="/signup" element={<Signup />} />


            {/* Family / General Protected Routes */}

            <Route
              path="/register"
              element={
                <ProtectedRoute
                  allowedRoles={['FAMILY', 'CITIZEN', 'PLV']}
                >
                  <Layout>
                    <RegisterCase />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Layout>
                    <DashboardRouter />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/rights"
              element={
                <ProtectedRoute>
                  <Layout>
                    <Rights />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/lawbot"
              element={
                <ProtectedRoute>
                  <Layout>
                    <LawBot />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/cases"
              element={
                <ProtectedRoute>
                  <Layout>
                    <Cases />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/documents"
              element={
                <ProtectedRoute>
                  <Layout>
                    <Documents />
                  </Layout>
                </ProtectedRoute>
              }
            />


            {/* Lawyer / PLV Review */}

            <Route
              path="/review"
              element={
                <ProtectedRoute
                  allowedRoles={['PLV', 'LAWYER', 'SYS_ADMIN']}
                >
                  <Layout>
                    <Review />
                  </Layout>
                </ProtectedRoute>
              }
            />


            {/* Legal Reviewer Source Governance */}

            <Route
              path="/legal-sources"
              element={
                <ProtectedRoute
                  allowedRoles={['LEGAL_REVIEWER', 'SYS_ADMIN']}
                >
                  <Layout>
                    <LegalSources />
                  </Layout>
                </ProtectedRoute>
              }
            />


            {/* Profile */}

            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <Layout>
                    <Profile />
                  </Layout>
                </ProtectedRoute>
              }
            />


            {/* Settings */}

            <Route
              path="/settings"
              element={
                <ProtectedRoute>
                  <Layout>
                    <Settings />
                  </Layout>
                </ProtectedRoute>
              }
            />


            {/* 404 */}

            <Route
              path="*"
              element={
                <Layout>
                  <div className="p-4 text-center">
                    <h1 className="text-2xl font-bold text-error-text">
                      404 - Page Not Found
                    </h1>
                  </div>
                </Layout>
              }
            />

          </Routes>
        </LanguageProvider>
      </AuthProvider>
    </Router>
  );
}

export default App;