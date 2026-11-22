import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useLanguage } from '../context/useLanguage';
import { useAuth } from '../context/useAuth';
import { fetchApi } from '../utils/api';
import {
  FileText,
  MapPin,
  Calendar,
  CheckCircle,
  Eye,
  EyeOff
} from 'lucide-react';

interface Offence {
  id?: string;
  act: string;
  section: string;
  isBailable: boolean | null;
  maxSentenceYears: number | null;
  punishableWithDeathOrLife: boolean;
}

interface Accused {
  id?: string;
  name: string;
  custodyStartDate: string | null;
  isFirstTimeOffender: boolean | null;
  otherPendingCases: boolean;
  offences: Offence[];
}

interface Case {
  id: string;
  cnrNumber: string | null;
  firNumber: string | null;
  policeStation: string;
  districtId: string;
  status: string;
  createdAt: string;
  assignedLawyer?: {
    id: string;
    phoneNumber: string;
  } | null;
  documents?: unknown[];
  accused?: Accused | null;
}

export const Cases: React.FC = () => {
  const { t, lang } = useLanguage();
  const { user } = useAuth();

  const isTamil = lang === 'ta';
  const isLegalReviewer = user?.role === 'LEGAL_REVIEWER';

  const [cases, setCases] = useState<Case[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);

  const text = {
    loading: isTamil ? 'வழக்குகள் ஏற்றப்படுகின்றன...' : 'Loading cases...',
    title: isTamil ? 'என் வழக்குகள்' : 'My Cases',
    subtitle: isTamil
      ? 'நீங்கள் பதிவு செய்த வழக்குகளைக் காணவும் கண்காணிக்கவும்.'
      : 'View and track your registered cases.',
    emptyTitle: isTamil ? 'வழக்குகள் எதுவும் இல்லை' : 'No Cases Found',
    emptyDescription: isTamil
      ? 'நீங்கள் இதுவரை எந்த வழக்கையும் பதிவு செய்யவில்லை.'
      : 'You have not registered any cases yet.',
    caseDetails: isTamil ? 'வழக்கு விவரங்கள்' : 'Case Details',
    caseId: isTamil ? 'வழக்கு அடையாள எண்' : 'Case ID',
    policeStation: isTamil ? 'காவல் நிலையம்' : 'Police Station',
    districtId: isTamil ? 'மாவட்ட அடையாள எண்' : 'District ID',
    firNumber: isTamil ? 'முதல் தகவல் அறிக்கை எண்' : 'FIR Number',
    cnrNumber: isTamil ? 'CNR எண்' : 'CNR Number',
    status: isTamil ? 'நிலை' : 'Status',
    registeredOn: isTamil ? 'பதிவு செய்யப்பட்ட தேதி' : 'Registered On',
    documents: isTamil ? 'ஆவணங்கள்' : 'Documents',
    assignedLawyer: isTamil ? 'ஒதுக்கப்பட்ட வழக்கறிஞர்' : 'Assigned Lawyer',
    notAvailable: isTamil ? 'கிடைக்கவில்லை' : 'Not available',
    notAssigned: isTamil ? 'ஒதுக்கப்படவில்லை' : 'Not assigned',
    lawyerAssigned: isTamil ? 'வழக்கறிஞர் ஒதுக்கப்பட்டார்' : 'Lawyer Assigned',
    pendingFir: isTamil ? 'FIR நிலுவையில் உள்ளது' : 'Pending FIR',
    new: isTamil ? 'புதியது' : 'NEW',
    hideDetails: isTamil ? 'விவரங்களை மறைக்க' : 'Hide Details',
    viewDetails: isTamil ? 'விவரங்களைக் காண்க' : 'View Details',
    accused: isTamil ? 'குற்றம் சாட்டப்பட்ட நபர்' : 'Accused Person',
    accusedName: isTamil ? 'பெயர்' : 'Name',
    arrestDate: isTamil ? 'கைது செய்யப்பட்ட தேதி' : 'Arrest Date',
    firstTime: isTamil ? 'முதல் முறை குற்றம்' : 'First-time offender',
    otherCases: isTamil ? 'பிற நிலுவை வழக்குகள்' : 'Other pending cases',
    offences: isTamil ? 'குற்ற விவரங்கள்' : 'Offences',
    law: isTamil ? 'சட்டம்' : 'Act',
    section: isTamil ? 'பிரிவு' : 'Section',
    bailable: isTamil ? 'ஜாமீனில் விடக்கூடியது' : 'Bailable',
    maxPunishment: isTamil ? 'அதிகபட்ச தண்டனை (ஆண்டுகள்)' : 'Maximum sentence (years)',
    deathLife: isTamil ? 'மரணம் அல்லது ஆயுள் தண்டனை' : 'Death or life imprisonment',
    yes: isTamil ? 'ஆம்' : 'Yes',
    no: isTamil ? 'இல்லை' : 'No',
    unknown: isTamil ? 'தெரியவில்லை' : 'Unknown'
  };

  const formatStatus = (status: string) => {
    if (status === 'NEW') return text.new;
    return status.replace(/_/g, ' ');
  };

  const formatDate = (date: string, includeTime = false) => {
    return new Date(date).toLocaleString(
      isTamil ? 'ta-IN' : 'en-IN',
      includeTime
        ? {
            dateStyle: 'short',
            timeStyle: 'short'
          }
        : {
            dateStyle: 'short'
          }
    );
  };

  useEffect(() => {
    // Legal Reviewers must not use the Citizen/Family cases endpoint.
    if (isLegalReviewer) {
      setLoading(false);
      return;
    }

    const loadCases = async () => {
      try {
        const data = await fetchApi('/cases/me');
        setCases(data.cases || []);
      } catch (err: any) {
        setError(err.message || 'Failed to load cases');
      } finally {
        setLoading(false);
      }
    };

    loadCases();
  }, [isLegalReviewer]);

  // Keep the Legal Reviewer in their own dashboard.
  if (isLegalReviewer) {
    return <Navigate to="/dashboard" replace />;
  }

  if (loading) {
    return (
      <div className="p-8 flex justify-center">
        <div className="animate-pulse text-text-muted">
          {text.loading}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8 text-center text-error-text">
        {error}
      </div>
    );
  }

  return (
    <div className="p-4 max-w-4xl mx-auto space-y-6">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-text-primary mb-1">
          {t('cases.title') || text.title}
        </h1>

        <p className="text-text-secondary">
          {t('cases.subtitle') || text.subtitle}
        </p>
      </header>

      {cases.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-lg p-12 text-center">
          <FileText size={48} className="mx-auto text-gray-300 mb-4" />

          <h2 className="text-lg font-medium text-text-primary mb-2">
            {text.emptyTitle}
          </h2>

          <p className="text-text-secondary">
            {text.emptyDescription}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {cases.map((c) => {
            const isExpanded = selectedCaseId === c.id;

            return (
              <div
                key={c.id}
                className="card p-5 hover:border-primary transition-colors flex flex-col h-full"
              >
                <div className="flex justify-between items-start mb-3">
                  <span
                    className={`text-xs font-bold px-2 py-1 rounded-full ${
                      c.status === 'NEW'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-warning-bg text-warning-text'
                    }`}
                  >
                    {formatStatus(c.status)}
                  </span>

                  <span className="text-text-muted text-xs flex items-center gap-1">
                    <Calendar size={12} />
                    {formatDate(c.createdAt)}
                  </span>
                </div>

                <h3 className="font-bold text-lg text-text-primary mb-1">
                  {c.firNumber
                    ? `FIR: ${c.firNumber}`
                    : text.pendingFir}
                </h3>

                {c.cnrNumber && (
                  <p className="text-sm font-medium text-text-secondary mb-2">
                    CNR: {c.cnrNumber}
                  </p>
                )}

                <div className="mt-2 space-y-2 flex-grow">
                  <p className="text-sm text-text-secondary flex items-center gap-2">
                    <MapPin size={16} className="text-primary/70" />
                    {c.policeStation}
                  </p>

                  {c.assignedLawyer && (
                    <p className="text-sm text-text-secondary flex items-center gap-2">
                      <CheckCircle size={16} className="text-success-text" />
                      {text.lawyerAssigned}
                    </p>
                  )}
                </div>

                {isExpanded && (
                  <div className="mt-4 p-4 bg-gray-50 border border-gray-200 rounded-lg space-y-3">
                    <h4 className="font-semibold text-text-primary">
                      {text.caseDetails}
                    </h4>

                    <div className="text-sm space-y-2">
                      <p><strong>{text.caseId}:</strong> {c.id}</p>
                      <p><strong>{text.policeStation}:</strong> {c.policeStation}</p>
                      <p><strong>{text.districtId}:</strong> {c.districtId}</p>
                      <p><strong>{text.firNumber}:</strong> {c.firNumber || text.notAvailable}</p>
                      <p><strong>{text.cnrNumber}:</strong> {c.cnrNumber || text.notAvailable}</p>
                      <p><strong>{text.status}:</strong> {formatStatus(c.status)}</p>
                      <p><strong>{text.registeredOn}:</strong> {formatDate(c.createdAt, true)}</p>
                      <p><strong>{text.documents}:</strong> {c.documents?.length ?? 0}</p>
                      <p>
                        <strong>{text.assignedLawyer}:</strong>{' '}
                        {c.assignedLawyer
                          ? c.assignedLawyer.phoneNumber
                          : text.notAssigned}
                      </p>
                    </div>

                    {c.accused && (
                      <div className="border-t pt-3 space-y-2 text-sm">
                        <h5 className="font-semibold text-text-primary">
                          {text.accused}
                        </h5>

                        <p>
                          <strong>{text.accusedName}:</strong> {c.accused.name}
                        </p>

                        <p>
                          <strong>{text.arrestDate}:</strong>{' '}
                          {c.accused.custodyStartDate
                            ? formatDate(c.accused.custodyStartDate)
                            : text.notAvailable}
                        </p>

                        <p>
                          <strong>{text.firstTime}:</strong>{' '}
                          {c.accused.isFirstTimeOffender === null
                            || c.accused.isFirstTimeOffender === undefined
                            ? text.unknown
                            : c.accused.isFirstTimeOffender
                              ? text.yes
                              : text.no}
                        </p>

                        <p>
                          <strong>{text.otherCases}:</strong>{' '}
                          {c.accused.otherPendingCases ? text.yes : text.no}
                        </p>

                        <h5 className="font-semibold text-text-primary pt-2">
                          {text.offences}
                        </h5>

                        {c.accused.offences?.length ? (
                          c.accused.offences.map((offence, index) => (
                            <div
                              key={offence.id || index}
                              className="border rounded-md p-3 space-y-1 bg-white"
                            >
                              <p><strong>{text.law}:</strong> {offence.act}</p>
                              <p><strong>{text.section}:</strong> {offence.section}</p>
                              <p>
                                <strong>{text.bailable}:</strong>{' '}
                                {offence.isBailable === null
                                  || offence.isBailable === undefined
                                  ? text.unknown
                                  : offence.isBailable
                                    ? text.yes
                                    : text.no}
                              </p>
                              <p>
                                <strong>{text.maxPunishment}:</strong>{' '}
                                {offence.maxSentenceYears ?? text.notAvailable}
                              </p>
                              <p>
                                <strong>{text.deathLife}:</strong>{' '}
                                {offence.punishableWithDeathOrLife
                                  ? text.yes
                                  : text.no}
                              </p>
                            </div>
                          ))
                        ) : (
                          <p>{text.notAvailable}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-4 pt-4 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCaseId(isExpanded ? null : c.id)
                    }
                    className="btn-primary w-full text-sm py-2 flex items-center justify-center gap-2"
                  >
                    {isExpanded ? (
                      <>
                        <EyeOff size={16} />
                        {text.hideDetails}
                      </>
                    ) : (
                      <>
                        <Eye size={16} />
                        {t('actions.view_details') || text.viewDetails}
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};