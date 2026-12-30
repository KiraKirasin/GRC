-- Compliance risk reassessment and mitigation executors
ALTER TABLE "RiskItem" ADD COLUMN "reassessmentLikelihood" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "RiskItem" ADD COLUMN "reassessmentImpact" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "RiskItem" ADD COLUMN "reassessmentControlLevel" INTEGER NOT NULL DEFAULT 1;
