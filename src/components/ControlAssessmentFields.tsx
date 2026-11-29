import { useTranslation } from 'react-i18next';
import {
  DESIGN_ASSESSMENTS,
  EVIDENCE_STATUSES,
  IMPLEMENTATION_STATUSES,
  OPERATING_EFFECTIVENESSES,
  calculateOverallControlStatus,
  normalizeControlAssessment,
  type ControlAssessmentFields as AssessmentValues,
  type OverallControlStatus,
} from '../lib/controlStatus';

export const overallStatusColors: Record<OverallControlStatus, string> = {
  effective: 'bg-emerald-100 text-emerald-700',
  in_progress: 'bg-blue-100 text-blue-700',
  planned: 'bg-slate-100 text-slate-700',
  evidence_pending: 'bg-amber-100 text-amber-700',
  assessment_pending: 'bg-violet-100 text-violet-700',
  needs_improvement: 'bg-orange-100 text-orange-700',
  ineffective: 'bg-red-100 text-red-700',
  not_implemented: 'bg-rose-100 text-rose-700',
  not_applicable: 'bg-purple-100 text-purple-700',
};

interface Props {
  value: AssessmentValues;
  onChange: (value: AssessmentValues) => void;
  disabled?: boolean;
}

export default function ControlAssessmentFields({ value, onChange, disabled }: Props) {
  const { t } = useTranslation();
  const values = normalizeControlAssessment(value);
  const overall = calculateOverallControlStatus(values);
  const fields = [
    { key: 'implementationStatus' as const, label: 'controls.assessment.implementationStatus', values: IMPLEMENTATION_STATUSES, namespace: 'controls.assessment.implementationStatuses' },
    { key: 'evidenceStatus' as const, label: 'controls.assessment.evidenceStatus', values: EVIDENCE_STATUSES, namespace: 'controls.assessment.evidenceStatuses' },
    { key: 'designAssessment' as const, label: 'controls.assessment.designAssessment', values: DESIGN_ASSESSMENTS, namespace: 'controls.assessment.designAssessments' },
    { key: 'operatingEffectiveness' as const, label: 'controls.assessment.operatingEffectiveness', values: OPERATING_EFFECTIVENESSES, namespace: 'controls.assessment.operatingEffectivenesses' },
  ];

  return (
    <section className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">{t('controls.assessment.title')}</h3>
          <p className="text-xs text-gray-500">{t('controls.assessment.description')}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-gray-500 mb-1">{t('controls.assessment.overallStatus')}</p>
          <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold ${overallStatusColors[overall]}`}>
            {t(`controls.assessment.overallStatuses.${overall}`)}
          </span>
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {fields.map(field => (
          <div key={field.key}>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t(field.label)}</label>
            <select
              value={values[field.key]}
              disabled={disabled}
              onChange={e => onChange({ ...values, [field.key]: e.target.value } as AssessmentValues)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm disabled:bg-gray-100"
            >
              {field.values.map(option => <option key={option} value={option}>{t(`${field.namespace}.${option}`)}</option>)}
            </select>
          </div>
        ))}
      </div>
    </section>
  );
}
