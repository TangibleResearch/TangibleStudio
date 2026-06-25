export type AIProviderId =
  | "openai"
  | "anthropic"
  | "azure-openai"
  | "google-gemini"
  | "groq"
  | "ollama"
  | "openai-compatible"
  | "custom";

export type AIProvider = {
  id: AIProviderId;
  label: string;
  defaultModel: string;
  baseUrl: string;
  apiKeyEnv: string;
  supportsStreaming: boolean;
  supportsTools: boolean;
  docsUrl: string;
};

export const AI_MODEL_PROVIDERS: AIProvider[] = [
  {
    id: "openai",
    label: "OpenAI",
    defaultModel: "gpt-4.1",
    baseUrl: "https://api.openai.com/v1",
    apiKeyEnv: "OPENAI_API_KEY",
    supportsStreaming: true,
    supportsTools: true,
    docsUrl: "https://platform.openai.com/docs"
  },
  {
    id: "anthropic",
    label: "Claude",
    defaultModel: "claude-3-5-sonnet-latest",
    baseUrl: "https://api.anthropic.com",
    apiKeyEnv: "ANTHROPIC_API_KEY",
    supportsStreaming: true,
    supportsTools: true,
    docsUrl: "https://docs.anthropic.com"
  },
  {
    id: "azure-openai",
    label: "Azure OpenAI",
    defaultModel: "gpt-4.1",
    baseUrl: "https://{resource}.openai.azure.com",
    apiKeyEnv: "AZURE_OPENAI_API_KEY",
    supportsStreaming: true,
    supportsTools: true,
    docsUrl: "https://learn.microsoft.com/azure/ai-services/openai"
  },
  {
    id: "google-gemini",
    label: "Google Gemini",
    defaultModel: "gemini-1.5-pro",
    baseUrl: "https://generativelanguage.googleapis.com",
    apiKeyEnv: "GEMINI_API_KEY",
    supportsStreaming: true,
    supportsTools: true,
    docsUrl: "https://ai.google.dev"
  },
  {
    id: "groq",
    label: "Groq",
    defaultModel: "llama-3.3-70b-versatile",
    baseUrl: "https://api.groq.com/openai/v1",
    apiKeyEnv: "GROQ_API_KEY",
    supportsStreaming: true,
    supportsTools: true,
    docsUrl: "https://console.groq.com/docs"
  },
  {
    id: "ollama",
    label: "Ollama",
    defaultModel: "llama3.1",
    baseUrl: "http://localhost:11434",
    apiKeyEnv: "none",
    supportsStreaming: true,
    supportsTools: false,
    docsUrl: "https://github.com/ollama/ollama"
  },
  {
    id: "openai-compatible",
    label: "OpenAI-compatible",
    defaultModel: "gpt-4.1",
    baseUrl: "https://api.example.com/v1",
    apiKeyEnv: "OPENAI_COMPATIBLE_API_KEY",
    supportsStreaming: true,
    supportsTools: true,
    docsUrl: "https://platform.openai.com/docs/api-reference"
  },
  {
    id: "custom",
    label: "Custom",
    defaultModel: "custom-model",
    baseUrl: "http://localhost:8000/v1",
    apiKeyEnv: "CUSTOM_AI_API_KEY",
    supportsStreaming: false,
    supportsTools: false,
    docsUrl: "https://github.com/TangibleResearch/TangibleStudio"
  }
];

export function getAIProvider(id: AIProviderId) {
  return AI_MODEL_PROVIDERS.find((provider) => provider.id === id) ?? AI_MODEL_PROVIDERS[0];
}

export function buildProviderConnection(id: AIProviderId, model?: string) {
  const provider = getAIProvider(id);
  return {
    provider,
    model: model || provider.defaultModel,
    headers: provider.apiKeyEnv === "none" ? {} : { Authorization: `Bearer \${${provider.apiKeyEnv}}` },
    baseUrl: provider.baseUrl
  };
}
