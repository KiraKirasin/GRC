-- Add independent assessment dimensions to the master and project-scoped controls.
ALTER TABLE "GRCControl" ADD COLUMN "implementationStatus" TEXT NOT NULL DEFAULT 'planned';
ALTER TABLE "GRCControl" ADD COLUMN "evidenceStatus" TEXT NOT NULL DEFAULT 'not_requested';
ALTER TABLE "GRCControl" ADD COLUMN "designAssessment" TEXT NOT NULL DEFAULT 'not_assessed';
ALTER TABLE "GRCControl" ADD COLUMN "operatingEffectiveness" TEXT NOT NULL DEFAULT 'not_tested';

ALTER TABLE "ProjectControl" ADD COLUMN "implementationStatus" TEXT NOT NULL DEFAULT 'planned';
ALTER TABLE "ProjectControl" ADD COLUMN "evidenceStatus" TEXT NOT NULL DEFAULT 'not_requested';
ALTER TABLE "ProjectControl" ADD COLUMN "designAssessment" TEXT NOT NULL DEFAULT 'not_assessed';
ALTER TABLE "ProjectControl" ADD COLUMN "operatingEffectiveness" TEXT NOT NULL DEFAULT 'not_tested';

-- Preserve useful legacy status information when possible.
UPDATE "GRCControl" SET "implementationStatus" = CASE
  WHEN "status" = 'implemented' THEN 'implemented'
  WHEN "status" = 'in_progress' THEN 'in_progress'
  WHEN "status" = 'not_applicable' THEN 'not_applicable'
  ELSE 'planned'
END;
UPDATE "ProjectControl" SET "implementationStatus" = CASE
  WHEN "status" = 'implemented' THEN 'implemented'
  WHEN "status" = 'in_progress' THEN 'in_progress'
  WHEN "status" = 'not_applicable' THEN 'not_applicable'
  ELSE 'planned'
END;
