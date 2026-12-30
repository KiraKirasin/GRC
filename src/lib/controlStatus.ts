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
export const OVERALL_CONTROL_STATUSES = [
  'planned', 'in_progress', 'evidence_pending', 'assessment_pending', 'needs_improvement',
  'ineffective', 'not_implemented', 'effective', 'not_applicable',
] as const;

export type ImplementationStatus = typeof IMPLEMENTATION_STATUSES[number];
export type EvidenceStatus = typeof EVIDENCE_STATUSES[number];
export type DesignAssessment = typeof DESIGN_ASSESSMENTS[number];
export type OperatingEffectiveness = typeof OPERATING_EFFECTIVENESSES[number];
export type OverallControlStatus = typeof OVERALL_CONTROL_STATUSES[number];

export interface ControlAssessmentFields {
  implementationStatus: ImplementationStatus;
  evidenceStatus: EvidenceStatus;
  designAssessment: DesignAssessment;
  operatingEffectiveness: OperatingEffectiveness;
}

export const DEFAULT_CONTROL_ASSESSMENT: ControlAssessmentFields = {
  implementationStatus: 'planned',
  evidenceStatus: 'not_requested',
  designAssessment: 'not_assessed',
  operatingEffectiveness: 'not_tested',
};

/**
 * Priority is deliberate: confirmed failure is never hidden by missing evidence or unfinished testing.
 * The implementation status provides lifecycle context; assessment failures take precedence over it.
 */
export function calculateOverallControlStatus(fields: ControlAssessmentFields): OverallControlStatus {
  if (fields.implementationStatus === 'not_applicable') return 'not_applicable';

  if (fields.designAssessment === 'design_inadequate' || fields.operatingEffectiveness === 'ineffective') {
    return 'ineffective';
  }
  if (fields.implementationStatus === 'not_implemented') return 'not_implemented';
  if (fields.implementationStatus === 'planned') return 'planned';

  if (
    fields.implementationStatus === 'partially_implemented' ||
    fields.evidenceStatus === 'insufficient_evidence' ||
    fields.evidenceStatus === 'evidence_expired' ||
    fields.designAssessment === 'design_needs_improvement' ||
    fields.operatingEffectiveness === 'partially_effective'
  ) {
    return 'needs_improvement';
  }

  if (fields.implementationStatus === 'in_progress') return 'in_progress';

  if (
    fields.implementationStatus === 'implemented' &&
    fields.evidenceStatus === 'evidence_validated' &&
    fields.designAssessment === 'design_adequate' &&
    fields.operatingEffectiveness === 'effective'
  ) {
    return 'effective';
  }

  if (
    fields.evidenceStatus === 'not_requested' ||
    fields.evidenceStatus === 'evidence_pending' ||
    fields.evidenceStatus === 'evidence_submitted' ||
    fields.evidenceStatus === 'under_review'
  ) {
    return 'evidence_pending';
  }

  return 'assessment_pending';
}

export function normalizeControlAssessment(input: Partial<ControlAssessmentFields>): ControlAssessmentFields {
  return {
    implementationStatus: IMPLEMENTATION_STATUSES.includes(input.implementationStatus as ImplementationStatus)
      ? input.implementationStatus as ImplementationStatus : DEFAULT_CONTROL_ASSESSMENT.implementationStatus,
    evidenceStatus: EVIDENCE_STATUSES.includes(input.evidenceStatus as EvidenceStatus)
      ? input.evidenceStatus as EvidenceStatus : DEFAULT_CONTROL_ASSESSMENT.evidenceStatus,
    designAssessment: DESIGN_ASSESSMENTS.includes(input.designAssessment as DesignAssessment)
      ? input.designAssessment as DesignAssessment : DEFAULT_CONTROL_ASSESSMENT.designAssessment,
    operatingEffectiveness: OPERATING_EFFECTIVENESSES.includes(input.operatingEffectiveness as OperatingEffectiveness)
      ? input.operatingEffectiveness as OperatingEffectiveness : DEFAULT_CONTROL_ASSESSMENT.operatingEffectiveness,
  };
}
