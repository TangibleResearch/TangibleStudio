export type View = "explorer" | "search" | "debug" | "agent" | "settings";
export type Panel = "terminal" | "debugConsole";
export type Screen = "splash" | "home" | "workbench";

export type FileEntry = {
  name: string;
  path: string;
  is_dir: boolean;
  children?: FileEntry[];
};

export type Theme = {
  name: string;
  mode: "dark" | "light";
  bg: string;
  side: string;
  panel: string;
  editor: string;
  text: string;
  muted: string;
  accent: string;
  keyword: string;
  string: string;
  number: string;
  comment: string;
};

export type ProjectConfig = {
  name: string;
  location: string;
  language: string;
  environment: string;
  packageManager: string;
};

export type AITrainingConfig = {
  enabled: boolean;
  backend: "Rust" | "C" | "Hybrid";
  threadBudget: number;
  memoryBudgetGb: number;
  precision: "fp32" | "bf16" | "int8";
};

export type AgentPermissionKey =
  | "readWorkspace"
  | "writeFiles"
  | "runTerminal"
  | "createProjects"
  | "inspectErrors"
  | "networkResearch"
  | "manageDependencies";

export type AgentPermission = {
  key: AgentPermissionKey;
  label: string;
  description: string;
  enabled: boolean;
  risk: "low" | "medium" | "high";
};

export type AgentMode = "Ask" | "Plan" | "Autopilot";

export type AgentConfig = {
  enabled: boolean;
  mode: AgentMode;
  modelProvider:
    | "openai"
    | "anthropic"
    | "azure-openai"
    | "google-gemini"
    | "groq"
    | "ollama"
    | "openai-compatible"
    | "custom";
  modelName: string;
  contextStrategy: "Focused file" | "Open files" | "Workspace map";
  maxSteps: number;
  permissions: AgentPermission[];
};

export type UIConfig = {
  density: "Compact" | "Comfortable" | "Spacious";
  editorFontSize: number;
  terminalFontSize: number;
  sidebarPosition: "Left" | "Right";
  animations: boolean;
};
