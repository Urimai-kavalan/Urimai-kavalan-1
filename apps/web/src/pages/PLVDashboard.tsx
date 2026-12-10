import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { useLanguage } from '../context/useLanguage';
import { fetchApi } from '../utils/api';

interface CaseRecord {
  id: string;
  firNumber?: string | null;
  cnrNumber?: string | null;
  policeStation: string;
  districtId: string;
  status: string;
  createdAt: string;
  assessments?: {
    id: string;
    overall: string;
    reviewDecision?: string | null;
  }[];
}

export const PLVDashboard = () => {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const isTamil = lang === 'ta';

  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    const loadCases = async () => {
      try {
        const data = await fetchApi('/cases');

        if (active) {
          setCases(data.cases || []);
        }
      } catch (err: any) {
        if (active) {
          setError(err.message || 'Unable to load cases');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadCases();

    return () => {
      active = false;
    };
  }, []);

  const pendingReviews = cases.filter((item) => {
    const latest = item.assessments?.[0];
    return latest && !latest.reviewDecision;
  }).length;

  const reviewedCases = cases.filter((item) => {
    const latest = item.assessments?.[0];
    return latest && !!latest.reviewDecision;
  }).length;

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-primary">
          {isTamil ? 'PLV டாஷ்போர்டு' : 'PLV Dashboard'}
        </h1>

        <p className="text-text-secondary mt-2">
          {isTamil
            ? 'வழக்குகளை ஆய்வு செய்து சட்ட உதவி செயல்முறையை நிர்வகிக்கவும்.'
            : 'Review cases and manage the legal assistance workflow.'}
        </p>

        <p className="text-sm text-text-secondary mt-1">
          {isTamil ? 'மாவட்டம்: ' : 'District: '}
          {user?.districtId ||
            (isTamil ? 'ஒதுக்கப்படவில்லை' : 'Not assigned')}
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="text-red-600 bg-red-50 rounded-lg p-3"
        >
          {error}
        </p>
      )}

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border rounded-xl p-5">
          <p className="text-sm text-text-secondary">
            {isTamil ? 'மாவட்ட வழக்குகள்' : 'District Cases'}
          </p>

          <p className="text-3xl font-bold mt-2">
            {loading ? '—' : cases.length}
          </p>
        </div>

        <div className="bg-white border rounded-xl p-5">
          <p className="text-sm text-text-secondary">
            {isTamil
              ? 'நிலுவை மதிப்பீடுகள்'
              : 'Pending Assessments'}
          </p>

          <p className="text-3xl font-bold mt-2">
            {loading ? '—' : pendingReviews}
          </p>
        </div>

        <div className="bg-white border rounded-xl p-5">
          <p className="text-sm text-text-secondary">
            {isTamil
              ? 'மதிப்பீடுகள் பரிசீலிக்கப்பட்டன'
              : 'Reviewed Assessments'}
          </p>

          <p className="text-3xl font-bold mt-2">
            {loading ? '—' : reviewedCases}
          </p>
        </div>
      </section>

      <section className="bg-white border rounded-xl p-6">
        <h2 className="text-lg font-semibold text-primary">
          {isTamil ? 'வழக்கு ஆய்வு' : 'Case Review'}
        </h2>

        <p className="text-sm text-text-secondary mt-2">
          {isTamil
            ? 'வழக்கு விவரங்கள், குற்றம் சாட்டப்பட்டவரின் தகவல்கள் மற்றும் ஜாமீன் தகுதியை ஆய்வு செய்யவும்.'
            : 'Review case details, accused information and bail eligibility assessments.'}
        </p>

        <Link
          to="/review"
          className="inline-block btn-primary mt-4"
        >
          {isTamil ? 'வழக்குகளைத் திறக்கவும்' : 'Open Case Review'}
        </Link>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link
          to="/documents"
          className="bg-white border rounded-xl p-5 hover:shadow-sm"
        >
          <h2 className="font-semibold text-primary">
            {isTamil ? 'ஆவணங்கள்' : 'Documents'}
          </h2>

          <p className="text-sm text-text-secondary mt-2">
            {isTamil
              ? 'வழக்கு தொடர்பான ஆவணங்களைப் பார்க்கவும்.'
              : 'View supporting case documents.'}
          </p>
        </Link>

        <Link
          to="/cases"
          className="bg-white border rounded-xl p-5 hover:shadow-sm"
        >
          <h2 className="font-semibold text-primary">
            {isTamil ? 'வழக்குகள்' : 'Cases'}
          </h2>

          <p className="text-sm text-text-secondary mt-2">
            {isTamil
              ? 'கிடைக்கும் வழக்குப் பதிவுகளைப் பார்க்கவும்.'
              : 'View available case records.'}
          </p>
        </Link>
      </section>
    </div>
  );
};

export default PLVDashboard;