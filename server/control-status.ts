export const IMPLEMENTATION_STATUSES = [
  'planned', 'in_progress', 'partially_implemented', 'implemented', 'not_implemented', 'not_applicable',
] as const;
export const EVIDENCE_STATUSES = [
  'not_requested', 'evidence_pending', 'evidence_submitted', 'under_review',
  'insufficient_evidence', 'evidence_validated', 'evidence_expired',
] as const;
export const DESIGN_ASSESSMENTS = [
  'not_assessed', 'design_adequate', 'design_needs_improvement', 'design_inadequate',
] as const;
export const OPERATING_EFFECTIVENESSES = [
  'not_tested', 'testing_in_progress', 'effective', 'partially_effective', 'ineffective', 'unable_to_conclude',
] as const;

export type ImplementationStatus = typeof IMPLEMENTATION_STATUSES[number];
export type EvidenceStatus = typeof EVIDENCE_STATUSES[number];
export type DesignAssessment = typeof DESIGN_ASSESSMENTS[number];
export type OperatingEffectiveness = typeof OPERATING_EFFECTIVENESSES[number];
export type OverallControlStatus =
  | 'planned' | 'in_progress' | 'evidence_pending' | 'assessment_pending'
  | 'needs_improvement' | 'ineffective' | 'not_implemented' | 'effective' | 'not_applicable';

export interface ControlAssessmentFields {
  implementationStatus: ImplementationStatus;
  evidenceStatus: EvidenceStatus;
  designAssessment: DesignAssessment;
  operatingEffectiveness: OperatingEffectiveness;
}

export function calculateOverallControlStatus(fields: ControlAssessmentFields): OverallControlStatus {
  if (fields.implementationStatus === 'not_applicable') return 'not_applicable';
  if (fields.designAssessment === 'design_inadequate' || fields.operatingEffectiveness === 'ineffective') return 'ineffective';
  if (fields.implementationStatus === 'not_implemented') return 'not_implemented';
  if (fields.implementationStatus === 'planned') return 'planned';
  if (
    fields.implementationStatus === 'partially_implemented' ||
    fields.evidenceStatus === 'insufficient_evidence' || fields.evidenceStatus === 'evidence_expired' ||
    fields.designAssessment === 'design_needs_improvement' || fields.operatingEffectiveness === 'partially_effective'
  ) return 'needs_improvement';
  if (fields.implementationStatus === 'in_progress') return 'in_progress';
  if (
    fields.implementationStatus === 'implemented' && fields.evidenceStatus === 'evidence_validated' &&
    fields.designAssessment === 'design_adequate' && fields.operatingEffectiveness === 'effective'
  ) return 'effective';
  if (['not_requested', 'evidence_pending', 'evidence_submitted', 'under_review'].includes(fields.evidenceStatus)) {
    return 'evidence_pending';
  }
  return 'assessment_pending';
}

function validated<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? value as T : fallback;
}

export function normalizeControlAssessment(raw: Record<string, unknown>): ControlAssessmentFields {
  return {
    implementationStatus: validated(raw.implementationStatus, IMPLEMENTATION_STATUSES, 'planned'),
    evidenceStatus: validated(raw.evidenceStatus, EVIDENCE_STATUSES, 'not_requested'),
    designAssessment: validated(raw.designAssessment, DESIGN_ASSESSMENTS, 'not_assessed'),
    operatingEffectiveness: validated(raw.operatingEffectiveness, OPERATING_EFFECTIVENESSES, 'not_tested'),
  };
}

export function controlAssessmentStatus(input: Record<string, unknown>): ControlAssessmentFields & { overallStatus: OverallControlStatus } {
  const fields = normalizeControlAssessment(input);
  return { ...fields, overallStatus: calculateOverallControlStatus(fields) };
}
