CREATE TABLE "CopilotSetting" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "defaultProvider" TEXT NOT NULL DEFAULT 'vertex_ai',
    "allowUserSelection" BOOLEAN NOT NULL DEFAULT true,
    "vertexProject" TEXT NOT NULL DEFAULT '',
    "vertexLocation" TEXT NOT NULL DEFAULT 'us-central1',
    "vertexFlashModel" TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
    "vertexProModel" TEXT NOT NULL DEFAULT 'gemini-2.5-pro',
    "vertexAccessToken" TEXT NOT NULL DEFAULT '',
    "openaiApiKey" TEXT NOT NULL DEFAULT '',
    "openaiBaseUrl" TEXT NOT NULL DEFAULT 'https://api.openai.com/v1',
    "openaiModel" TEXT NOT NULL DEFAULT 'gpt-4o-mini',
    "updatedAt" DATETIME NOT NULL,
    "updatedBy" TEXT
);
