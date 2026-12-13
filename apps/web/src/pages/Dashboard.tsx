import React, { useEffect, useState } from 'react';
import { useLanguage } from '../context/useLanguage';
import { PlusCircle, FileText, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { fetchApi } from '../utils/api';

interface CaseItem {
id: string;
firNumber?: string;
policeStation?: string;
districtId?: string | null;
status?: string;
createdAt?: string;
}

export const Dashboard: React.FC = () => {
const { t, lang } = useLanguage();

const [cases, setCases] = useState<CaseItem[]>([]);
const [loading, setLoading] = useState(true);
const [error, setError] = useState('');

useEffect(() => {
let cancelled = false;

const loadCases = async () => {
  try {
    const data = await fetchApi('/cases/me');

    if (!cancelled) {
      setCases(Array.isArray(data.cases) ? data.cases : []);
      setError('');
    }
  } catch (err) {
    if (!cancelled) {
      setError(
        err instanceof Error ? err.message : 'Unable to load cases'
      );
    }
  } finally {
    if (!cancelled) {
      setLoading(false);
    }
  }
};

loadCases();

return () => {
  cancelled = true;
};

}, []);

const formatDate = (date?: string) => {
if (!date) return '';

const parsedDate = new Date(date);

return Number.isNaN(parsedDate.getTime())
  ? ''
  : parsedDate.toLocaleDateString();

};

return (
<div className="p-4 max-w-4xl mx-auto space-y-6">
<header className="mb-6">
<h1 className="text-2xl font-bold text-text-primary mb-1">
{t('dashboard.title')}
</h1>
<p className="text-text-secondary">{t('dashboard.subtitle')}</p>
</header>

  {/* Primary Action */}
  <section className="bg-primary/5 border border-primary/20 rounded-lg p-6">
    <div className="flex items-start justify-between">
      <div>
        <h2 className="text-lg font-bold text-primary mb-2">
          {t('dashboard.need_aid')}
        </h2>

        <p className="text-sm text-text-secondary mb-4">
          {t('dashboard.register_desc')}
        </p>

        <Link to="/register" className="btn-primary">
          <PlusCircle className="mr-2" size={18} />
          {t('actions.register')}
        </Link>
      </div>
    </div>
  </section>

  {/* Active Cases - Real API Data */}
  <section>
    <h3 className="text-lg font-bold text-text-primary mb-4">
      {t('dashboard.active_cases')}
    </h3>

    {loading ? (
      <div className="card p-6 text-center text-text-secondary">
        Loading cases...
      </div>
    ) : error ? (
      <div className="card p-6 text-center text-error-text">
        {error}
      </div>
    ) : cases.length === 0 ? (
      <div className="card p-6 text-center">
        <FileText
          size={28}
          className="mx-auto mb-3 text-text-muted"
        />
        <p className="font-medium text-text-primary">
          No active cases
        </p>
        <p className="text-sm text-text-secondary mt-1">
          Register a case to see it here.
        </p>
      </div>
    ) : (
      <div className="grid gap-4 sm:grid-cols-2">
        {cases.map((caseRecord) => (
          <div
            key={caseRecord.id}
            className="card p-4 hover:border-primary transition-colors"
          >
            <div className="flex justify-between items-start mb-2">
              <span className="text-xs font-bold px-2 py-1 bg-warning-bg text-warning-text rounded-full">
                {caseRecord.districtId == null
                  ? lang === 'ta'
                    ? 'அதிகார வரம்பு சரிபார்ப்பு நிலுவையில்'
                    : 'Pending jurisdiction verification'
                  : caseRecord.status || t('dashboard.status_pending')}
              </span>

              <span className="text-text-muted text-xs">
                {formatDate(caseRecord.createdAt)}
              </span>
            </div>

            <h4 className="font-bold text-text-primary mb-1">
              FIR: {caseRecord.firNumber || 'Not assigned'}
            </h4>

            <p className="text-sm text-text-secondary">
              {caseRecord.policeStation || 'Police station not specified'}
            </p>

            <div className="mt-4 pt-4 border-t border-gray-100">
              <Link
                to="/cases"
                className="text-primary text-sm font-medium hover:underline inline-flex items-center"
              >
                <FileText size={16} className="mr-1" />
                {t('actions.view_details')}
              </Link>
            </div>
          </div>
        ))}
      </div>
    )}
  </section>

  {/* Quick Links */}
  <section className="grid gap-4 grid-cols-2 sm:grid-cols-4 mt-8">
    <Link
      to="/rights"
      className="flex flex-col items-center p-4 bg-bg-surface rounded-lg border border-gray-200 hover:bg-bg-muted transition-colors text-center"
    >
      <Search className="text-secondary mb-2" size={24} />
      <span className="text-sm font-medium">{t('nav.rights')}</span>
    </Link>
  </section>
</div>

);
};