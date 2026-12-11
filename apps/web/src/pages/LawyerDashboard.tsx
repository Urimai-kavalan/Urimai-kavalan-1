import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchApi } from '../utils/api';

interface AssignedCase {
  id: string;
  firNumber?: string | null;
  cnrNumber?: string | null;
  policeStation?: string | null;
  status: string;
  accused?: {
    name?: string;
    offences?: Array<{
      id: string;
      section?: string;
      description?: string;
    }>;
  } | null;
  documents?: Array<{
    id: string;
    documentType: string;
    isVerified: boolean;
  }>;
  assessments?: Array<{
    id: string;
    overall?: string;
    reviewDecision?: string | null;
    createdAt?: string;
  }>;
}

export default function LawyerDashboard() {
  const [cases, setCases] = useState<AssignedCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    fetchApi('/cases/assigned')
      .then((response: { cases: AssignedCase[] }) => {
        if (active) {
          setCases(response.cases ?? []);
        }
      })
      .catch((error: unknown) => {
        console.error('Failed to load assigned cases:', error);
        if (active) {
          setError('Unable to load assigned cases.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <main className="p-6">Loading assigned cases...</main>;
  }

  if (error) {
    return (
      <main className="p-6">
        <h1 className="text-2xl font-bold">Lawyer Dashboard</h1>
        <p className="mt-4 text-red-600">{error}</p>
      </main>
    );
  }

  const pendingCases = cases.filter(
    (item) => !item.assessments?.[0]?.reviewDecision
  );

  const documentCount = cases.reduce(
    (total, item) => total + (item.documents?.length ?? 0),
    0
  );

  return (
    <main className="space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-bold">Lawyer Dashboard</h1>
        <p className="mt-2 text-gray-500">
          Manage your assigned legal-aid cases.
        </p>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border p-4">
          <p className="text-sm text-gray-500">Assigned Cases</p>
          <p className="mt-2 text-2xl font-bold">{cases.length}</p>
        </div>

        <div className="rounded-lg border p-4">
          <p className="text-sm text-gray-500">Pending Review</p>
          <p className="mt-2 text-2xl font-bold">
            {pendingCases.length}
          </p>
        </div>

        <div className="rounded-lg border p-4">
          <p className="text-sm text-gray-500">Documents</p>
          <p className="mt-2 text-2xl font-bold">{documentCount}</p>
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-xl font-semibold">
          My Assigned Cases
        </h2>

        {cases.length === 0 ? (
          <div className="rounded-lg border p-6 text-center">
            <p className="font-medium">No cases assigned yet.</p>
            <p className="mt-2 text-sm text-gray-500">
              Your assigned cases will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {cases.map((item) => (
              <article
                key={item.id}
                className="rounded-lg border p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">
                      {item.accused?.name || 'Accused details unavailable'}
                    </h3>

                    <p className="mt-1 text-sm text-gray-500">
                      FIR: {item.firNumber || 'N/A'}
                    </p>

                    <p className="text-sm text-gray-500">
                      CNR: {item.cnrNumber || 'N/A'}
                    </p>
                  </div>

                  <span className="rounded-full bg-gray-100 px-3 py-1 text-sm">
                    {item.status.replace(/_/g, ' ')}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                  <p>
                    <strong>Police Station:</strong>{' '}
                    {item.policeStation || 'N/A'}
                  </p>

                  <p>
                    <strong>Documents:</strong>{' '}
                    {item.documents?.length ?? 0}
                  </p>

                  <p>
                    <strong>Assessment:</strong>{' '}
                    {item.assessments?.[0]?.overall || 'Not available'}
                  </p>

                  <p>
                    <strong>Review:</strong>{' '}
                    {item.assessments?.[0]?.reviewDecision || 'Pending'}
                  </p>
                </div>

                <div className="mt-4">
                  <Link
                    to="/review"
                    className="inline-block rounded-md bg-blue-600 px-4 py-2 text-sm text-white"
                  >
                    View Cases
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
