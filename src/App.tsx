import { open } from "@tauri-apps/plugin-dialog";
import { Terminal as XTerm } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import {
  Bug,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Cpu,
  File,
  FileJson,
  Files,
  FileText,
  Folder,
  FolderOpen,
  Hash,
  KeyRound,
  LayoutDashboard,
  Moon,
  Palette,
  Play,
  Plus,
  Save,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Sun,
  WandSparkles,
  Terminal as TerminalIcon
} from "lucide-react";
import { KeyboardEvent, PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { AI_MODEL_PROVIDERS, getAIProvider } from "./aiProviders";
import { highlight, languageFromPath } from "./syntax";
import {
  createProject,
  listFiles,
  onTerminalOutput,
  readFile,
  resizeTerminal,
  saveFile,
  setWorkspace,
  startTerminal,
  writeTerminal
} from "./tauri";
import type { AgentConfig, AgentPermission, AgentPermissionKey, AITrainingConfig, FileEntry, Panel, ProjectConfig, Screen, Theme, UIConfig, View } from "./types";

const inTauri = "__TAURI_INTERNALS__" in window;

const themes: Theme[] = [
  {
    name: "Workbench Dark",
    mode: "dark",
    bg: "#15171c",
    side: "#20232b",
    panel: "#252932",
    editor: "#111318",
    text: "#e8edf2",
    muted: "#8e98a7",
    accent: "#4ea1ff",
    keyword: "#82aaff",
    string: "#c3e88d",
    number: "#f78c6c",
    comment: "#697386"
  },
  {
    name: "Quiet Light",
    mode: "light",
    bg: "#f5f6f8",
    side: "#e6e8ec",
    panel: "#ffffff",
    editor: "#fbfbfc",
    text: "#1f2630",
    muted: "#657080",
    accent: "#0969da",
    keyword: "#7c3aed",
    string: "#1a7f37",
    number: "#bc4c00",
    comment: "#6e7781"
  },
  {
    name: "Solar Ember",
    mode: "dark",
    bg: "#171615",
    side: "#24211f",
    panel: "#2c2824",
    editor: "#141312",
    text: "#f4eee8",
    muted: "#a79c92",
    accent: "#d18b47",
    keyword: "#f0a45d",
    string: "#98c379",
    number: "#e06c75",
    comment: "#80736a"
  }
];

const languageOptions = [
  "Rust",
  "Tauri + React",
  "TypeScript",
  "JavaScript",
  "Python",
  "Java",
  "Go",
  "C#",
  "C++",
  "Kotlin",
  "Swift",
  "Ruby",
  "PHP"
];

const languageWords = [
  "async",
  "await",
  "class",
  "const",
  "def",
  "else",
  "enum",
  "export",
  "fn",
  "for",
  "from",
  "function",
  "if",
  "impl",
  "import",
  "interface",
  "let",
  "match",
  "pub",
  "return",
  "struct",
  "type",
  "use",
  "while"
];

const commandWords = ["cargo check", "cargo run", "clear", "git status", "ls -la", "npm install", "npm run dev", "npm run build", "pwd", "python main.py"];
const pairs: Record<string, string> = { "(": ")", "[": "]", "{": "}", "\"": "\"", "'": "'", "`": "`" };

const defaultCode = `import React from "react";

export function Welcome() {
  const name = "Studio workspace";
  return <h1>{name}</h1>;
}`;

const emptyProject: ProjectConfig = {
  name: "",
  location: "",
  language: "Rust",
  environment: "none",
  packageManager: "Cargo"
};

const defaultAITraining: AITrainingConfig = {
  enabled: false,
  backend: "Hybrid",
  threadBudget: Math.max(1, Math.min(8, navigator.hardwareConcurrency || 4)),
  memoryBudgetGb: 4,
  precision: "bf16"
};

const defaultAgentPermissions: AgentPermission[] = [
  {
    key: "readWorkspace",
    label: "Read workspace",
    description: "Inspect files, symbols, and project structure for context.",
    enabled: true,
    risk: "low"
  },
  {
    key: "writeFiles",
    label: "Write files",
    description: "Create and edit source files after a plan is accepted.",
    enabled: false,
    risk: "medium"
  },
  {
    key: "runTerminal",
    label: "Run terminal",
    description: "Execute build, test, lint, and scaffold commands.",
    enabled: false,
    risk: "high"
  },
  {
    key: "createProjects",
    label: "Create projects",
    description: "Generate app/service structures, configs, and starter code.",
    enabled: true,
    risk: "medium"
  },
  {
    key: "inspectErrors",
    label: "Inspect errors",
    description: "Use diagnostics and terminal output to propose fixes.",
    enabled: true,
    risk: "low"
  },
  {
    key: "networkResearch",
    label: "Network research",
    description: "Look up docs, package info, and framework patterns.",
    enabled: false,
    risk: "high"
  },
  {
    key: "manageDependencies",
    label: "Manage dependencies",
    description: "Install, update, or remove packages for the active project.",
    enabled: false,
    risk: "high"
  }
];

const defaultAgent: AgentConfig = {
  enabled: true,
  mode: "Plan",
  modelProvider: "openai",
  modelName: "gpt-4.1",
  contextStrategy: "Workspace map",
  maxSteps: 8,
  permissions: defaultAgentPermissions
};

const defaultUIConfig: UIConfig = {
  density: "Comfortable",
  editorFontSize: 13,
  terminalFontSize: 13,
  sidebarPosition: "Left",
  animations: true
};

function flattenFiles(entries: FileEntry[]): FileEntry[] {
  return entries.flatMap((entry) => [entry, ...(entry.children ? flattenFiles(entry.children) : [])]);
}

export function App() {
  const [screen, setScreen] = useState<Screen>("splash");
  const [view, setView] = useState<View>("explorer");
  const [panel, setPanel] = useState<Panel>("terminal");
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [openPath, setOpenPath] = useState("untitled.tsx");
  const [code, setCode] = useState(defaultCode);
  const [cursor, setCursor] = useState(defaultCode.length);
  const [dirty, setDirty] = useState(false);
  const [terminalInput, setTerminalInput] = useState("");
  const [commandQuery, setCommandQuery] = useState("");
  const [debugging, setDebugging] = useState(false);
  const [breakpoints, setBreakpoints] = useState<number[]>([4]);
  const [showWizard, setShowWizard] = useState(false);
  const [project, setProject] = useState<ProjectConfig>(emptyProject);
  const [sidebarWidth, setSidebarWidth] = useState(280);
  const [gutterWidth, setGutterWidth] = useState(54);
  const [panelHeight, setPanelHeight] = useState(230);
  const [agentLog, setAgentLog] = useState<string[]>(["Assistant ready. No changes happen without granted permissions."]);
  const [agentTask, setAgentTask] = useState("Plan a small AI feature for this project.");
  const [aiTraining, setAITraining] = useState<AITrainingConfig>(() => {
    const saved = localStorage.getItem("tangible-ai-training");
    return saved ? { ...defaultAITraining, ...safeParse(saved) } : defaultAITraining;
  });
  const [agent, setAgent] = useState<AgentConfig>(() => {
    const saved = localStorage.getItem("tangible-agent");
    return saved ? hydrateAgent(safeParse(saved)) : defaultAgent;
  });
  const [uiConfig, setUIConfig] = useState<UIConfig>(() => {
    const saved = localStorage.getItem("tangible-ui-config");
    return saved ? { ...defaultUIConfig, ...safeParse(saved) } : defaultUIConfig;
  });
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pendingCursor = useRef<number | null>(null);
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem("tangible-theme");
    return themes.find((item) => item.name === saved) ?? themes[0];
  });

  useEffect(() => {
    const timer = window.setTimeout(() => setScreen("home"), 1200);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.mode = theme.mode;
    for (const [key, value] of Object.entries(theme)) {
      if (key !== "name" && key !== "mode") {
        document.documentElement.style.setProperty(`--${key}`, value);
      }
    }
    localStorage.setItem("tangible-theme", theme.name);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("tangible-ai-training", JSON.stringify(aiTraining));
  }, [aiTraining]);

  useEffect(() => {
    localStorage.setItem("tangible-agent", JSON.stringify(agent));
  }, [agent]);

  useEffect(() => {
    document.documentElement.dataset.density = uiConfig.density.toLowerCase();
    document.documentElement.style.setProperty("--editor-font-size", `${uiConfig.editorFontSize}px`);
    document.documentElement.style.setProperty("--terminal-font-size", `${uiConfig.terminalFontSize}px`);
    document.documentElement.style.setProperty("--motion", uiConfig.animations ? "120ms" : "0ms");
    localStorage.setItem("tangible-ui-config", JSON.stringify(uiConfig));
  }, [uiConfig]);

  useEffect(() => {
    if (screen !== "workbench") return;
    listFiles().then(setFiles).catch(() => setFiles([]));
    startTerminal().catch(() => undefined);
  }, [screen]);

  useEffect(() => {
    if (pendingCursor.current === null) return;
    textareaRef.current?.setSelectionRange(pendingCursor.current, pendingCursor.current);
    pendingCursor.current = null;
  }, [code]);

  const flatFiles = useMemo(() => flattenFiles(files).filter((file) => !file.is_dir), [files]);
  const lineCount = code.split("\n").length;
  const editorSuggestions = useMemo(() => getEditorSuggestions(code, cursor), [code, cursor]);
  const terminalSuggestions = useMemo(() => commandWords.filter((word) => word.startsWith(terminalInput.trim())).slice(0, 5), [terminalInput]);

  async function openFile(path: string) {
    const contents = await readFile(path);
    setOpenPath(path);
    setCode(contents);
    setCursor(contents.length);
    setDirty(false);
  }

  async function saveOpenFile() {
    await saveFile(openPath, code);
    setDirty(false);
    setFiles(await listFiles());
  }

  async function createNewFile(path: string) {
    const cleanPath = path.trim().replace(/^\/+/, "");
    if (!cleanPath) return;
    await saveFile(cleanPath, "");
    setFiles(await listFiles());
    setOpenPath(cleanPath);
    setCode("");
    setCursor(0);
    setDirty(false);
  }

  async function pickFolderForWorkspace() {
    if (!inTauri) {
      setScreen("workbench");
      return;
    }
    const selected = await open({ directory: true, multiple: false, title: "Open Folder" });
    if (typeof selected === "string") {
      setFiles(await setWorkspace(selected));
      setOpenPath("untitled.tsx");
      setCode(defaultCode);
      setScreen("workbench");
    }
  }

  async function pickProjectLocation() {
    if (!inTauri) return;
    const selected = await open({ directory: true, multiple: false, title: "Choose Project Location" });
    if (typeof selected === "string") setProject((current) => ({ ...current, location: selected }));
  }

  async function submitProject() {
    const nextProject = normalizeProject(project);
    setFiles(await createProject(nextProject));
    setProject(emptyProject);
    setShowWizard(false);
    setOpenPath("README.md");
    setCode("# " + nextProject.name + "\n");
    setScreen("workbench");
  }

  async function submitTerminal(command: string) {
    if (!command.trim()) return;
    setTerminalInput("");
    if (inTauri) {
      await writeTerminal(`${command}\n`);
    }
  }

  function submitCommand() {
    const query = commandQuery.trim();
    if (!query) return;
    setCommandQuery("");

    if (query.startsWith(">")) {
      setPanel("terminal");
      submitTerminal(query.slice(1).trim());
      return;
    }

    if (query.startsWith("?")) {
      setAgentTask(query.slice(1).trim() || agentTask);
      runAgentWorkflow(query.slice(1).trim() || agentTask);
      return;
    }

    const match = flatFiles.find((file) => file.path.toLowerCase().includes(query.toLowerCase()));
    if (match) {
      openFile(match.path);
      setView("explorer");
    }
  }

  function runAgentWorkflow(template?: string) {
    const task = template ?? agentTask;
    const activePermissions = agent.permissions.filter((permission) => permission.enabled).map((permission) => permission.label);
    const plan = [
      `Task: ${task}`,
      `Mode: ${agent.mode}. Model: ${agent.modelProvider} / ${agent.modelName}.`,
      `Context: ${agent.contextStrategy}. Max steps: ${agent.maxSteps}.`,
      `Granted: ${activePermissions.join(", ") || "none"}.`,
      "Plan queued: map workspace, design architecture, generate files, run checks, explain risks."
    ];
    setAgentLog((current) => [...plan, ...current].slice(0, 18));
    setView("agent");
  }

  function updateAgentPermission(key: AgentPermissionKey, enabled: boolean) {
    setAgent((current) => ({
      ...current,
      permissions: current.permissions.map((permission) => (permission.key === key ? { ...permission, enabled } : permission))
    }));
  }

  function insertEditorSuggestion(word: string) {
    const match = code.slice(0, cursor).match(/[A-Za-z_][A-Za-z0-9_]*$/);
    const start = match ? cursor - match[0].length : cursor;
    const next = code.slice(0, start) + word + code.slice(cursor);
    setCode(next);
    setCursor(start + word.length);
    setDirty(true);
  }

  function toggleBreakpoint(line: number) {
    setBreakpoints((current) =>
      current.includes(line) ? current.filter((item) => item !== line) : [...current, line].sort((a, b) => a - b)
    );
  }

  function handleEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const target = event.currentTarget;
    if ((event.key === "Tab" || event.key === "Enter") && editorSuggestions[0]) {
      event.preventDefault();
      insertEditorSuggestion(editorSuggestions[0]);
      return;
    }

    const close = pairs[event.key];
    if (!close) return;

    const start = target.selectionStart;
    const end = target.selectionEnd;
    const selected = code.slice(start, end);
    const next = code.slice(0, start) + event.key + selected + close + code.slice(end);
    event.preventDefault();
    setCode(next);
    setDirty(true);
    const nextCursor = start + 1 + selected.length;
    setCursor(nextCursor);
    pendingCursor.current = nextCursor;
  }

  function startResize(
    event: PointerEvent,
    direction: "sidebar" | "sidebarReverse" | "gutter" | "panel",
    current: number,
    setter: (value: number) => void,
    min: number,
    max: number
  ) {
    const startX = event.clientX;
    const startY = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);

    function move(pointerEvent: globalThis.PointerEvent) {
      const delta =
        direction === "panel"
          ? startY - pointerEvent.clientY
          : direction === "sidebarReverse"
            ? startX - pointerEvent.clientX
            : pointerEvent.clientX - startX;
      setter(Math.max(min, Math.min(max, current + delta)));
    }

    function stop() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    }

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  }

  if (screen === "splash") return <SplashScreen />;
  if (screen === "home") {
    return (
      <HomeScreen
        project={project}
        showWizard={showWizard}
        onOpenFolder={pickFolderForWorkspace}
        onPickLocation={pickProjectLocation}
        onProject={setProject}
        onShowWizard={() => setShowWizard(true)}
        onSubmitProject={submitProject}
      />
    );
  }

  return (
    <main
      className="app-shell"
      style={{
        gridTemplateColumns:
          uiConfig.sidebarPosition === "Left"
            ? `48px ${sidebarWidth}px 6px minmax(0, 1fr)`
            : `48px minmax(0, 1fr) 6px ${sidebarWidth}px`
      }}
    >
      <aside className="activity-bar">
        <IconButton active={view === "explorer"} label="Explorer" onClick={() => setView("explorer")}>
          <Files size={20} />
        </IconButton>
        <IconButton active={view === "search"} label="Search" onClick={() => setView("search")}>
          <Search size={20} />
        </IconButton>
        <IconButton active={view === "debug"} label="Debug" onClick={() => setView("debug")}>
          <Bug size={20} />
        </IconButton>
        <IconButton active={view === "agent"} label="Assistant" onClick={() => setView("agent")}>
          <Bot size={20} />
        </IconButton>
        <span className="activity-spacer" />
        <IconButton active={view === "settings"} label="Settings" onClick={() => setView("settings")}>
          <Settings size={20} />
        </IconButton>
      </aside>

      <aside className="sidebar" style={{ gridColumn: uiConfig.sidebarPosition === "Left" ? 2 : 4 }}>
        {view === "explorer" && <Explorer files={files} openPath={openPath} onCreateFile={createNewFile} onOpen={openFile} />}
        {view === "search" && <SearchPane files={flatFiles} onOpen={openFile} />}
        {view === "debug" && (
          <DebugPane debugging={debugging} breakpoints={breakpoints} onToggle={() => setDebugging((value) => !value)} />
        )}
        {view === "agent" && (
          <AgentPane
            agent={agent}
            agentLog={agentLog}
            task={agentTask}
            onAgent={setAgent}
            onPermission={updateAgentPermission}
            onRun={runAgentWorkflow}
            onTask={setAgentTask}
          />
        )}
        {view === "settings" && (
          <SettingsPane
            agent={agent}
            aiTraining={aiTraining}
            theme={theme}
            themes={themes}
            uiConfig={uiConfig}
            onAgent={setAgent}
            onAITraining={setAITraining}
            onTheme={setTheme}
            onUIConfig={setUIConfig}
          />
        )}
      </aside>
      <div
        className="resize-handle resize-handle-vertical"
        style={{ gridColumn: 3 }}
        role="separator"
        aria-label="Resize sidebar"
        onPointerDown={(event) =>
          startResize(
            event,
            uiConfig.sidebarPosition === "Left" ? "sidebar" : "sidebarReverse",
            sidebarWidth,
            setSidebarWidth,
            180,
            520
          )
        }
      />

      <section
        className="workspace"
        style={{
          gridColumn: uiConfig.sidebarPosition === "Left" ? 4 : 2,
          gridTemplateRows: `48px minmax(0, 1fr) 6px ${panelHeight}px 22px`
        }}
      >
        <header className="titlebar">
          <div>
            <strong>{openPath}</strong>
            <span>{dirty ? "Unsaved changes" : languageFromPath(openPath)}</span>
          </div>
          <form
            className="command-bar"
            onSubmit={(event) => {
              event.preventDefault();
              submitCommand();
            }}
          >
            <Search size={14} />
            <input
              aria-label="Command bar"
              placeholder="Search files, > run command, ? ask assistant"
              value={commandQuery}
              onChange={(event) => setCommandQuery(event.target.value)}
            />
          </form>
          <div className="toolbar">
            <button title="Open Folder" onClick={pickFolderForWorkspace}>
              <FolderOpen size={16} />
            </button>
            <button title="Save" onClick={saveOpenFile}>
              <Save size={16} />
            </button>
            <button title={debugging ? "Stop debugging" : "Start debugging"} onClick={() => setDebugging((value) => !value)}>
              {debugging ? <Square size={16} /> : <Play size={16} />}
            </button>
          </div>
        </header>

        <section className="editor-wrap" style={{ gridTemplateColumns: `${gutterWidth}px 6px minmax(0, 1fr)` }}>
          <div className="gutter" aria-hidden="true">
            {Array.from({ length: lineCount }, (_, index) => {
              const line = index + 1;
              return (
                <button
                  className={breakpoints.includes(line) ? "line breakpoint" : "line"}
                  key={line}
                  onClick={() => toggleBreakpoint(line)}
                >
                  {line}
                </button>
              );
            })}
          </div>
          <div
            className="resize-handle resize-handle-vertical resize-handle-gutter"
            role="separator"
            aria-label="Resize editor gutter"
            onPointerDown={(event) => startResize(event, "gutter", gutterWidth, setGutterWidth, 42, 96)}
          />
          <div className="editor-layer">
            <pre className="highlight" dangerouslySetInnerHTML={{ __html: highlight(code) }} />
            <textarea
              ref={textareaRef}
              aria-label="Code editor"
              spellCheck={false}
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
                setCursor(event.target.selectionStart);
                setDirty(true);
              }}
              onKeyDown={handleEditorKeyDown}
              onSelect={(event) => setCursor(event.currentTarget.selectionStart)}
            />
            {editorSuggestions.length > 0 && (
              <div className="suggestions editor-suggestions">
                <div className="ghost">{editorSuggestions[0]}</div>
                {editorSuggestions.map((item) => (
                  <button key={item} onMouseDown={(event) => event.preventDefault()} onClick={() => insertEditorSuggestion(item)}>
                    {item}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <div
          className="resize-handle resize-handle-horizontal"
          role="separator"
          aria-label="Resize bottom panel"
          onPointerDown={(event) => startResize(event, "panel", panelHeight, setPanelHeight, 120, 520)}
        />
        <section className="bottom-panel">
          <div className="panel-tabs">
            <button className={panel === "terminal" ? "active" : ""} onClick={() => setPanel("terminal")}>
              <TerminalIcon size={15} /> Terminal
            </button>
            <button className={panel === "debugConsole" ? "active" : ""} onClick={() => setPanel("debugConsole")}>
              <Bug size={15} /> Debug Console
            </button>
          </div>
          {panel === "terminal" ? (
            <Terminal
              input={terminalInput}
              suggestions={terminalSuggestions}
              onInput={setTerminalInput}
            />
          ) : (
            <DebugConsole debugging={debugging} openPath={openPath} breakpoints={breakpoints} />
          )}
        </section>
        <footer className="statusbar">
          <span>{files.length ? `${flatFiles.length} files` : "No folder opened"}</span>
          <span>{languageFromPath(openPath)}</span>
          <span>{lineCount} lines</span>
          <span>Assistant: {agent.mode}</span>
        </footer>
      </section>
    </main>
  );
}

function SplashScreen() {
  return (
    <main className="launch-screen">
      <img className="brand-logo splash-logo" src="/logo.png" alt="Tangible Studio" />
      <p>Loading workspace tools</p>
    </main>
  );
}

function HomeScreen({
  project,
  showWizard,
  onOpenFolder,
  onPickLocation,
  onProject,
  onShowWizard,
  onSubmitProject
}: {
  project: ProjectConfig;
  showWizard: boolean;
  onOpenFolder: () => void;
  onPickLocation: () => void;
  onProject: (project: ProjectConfig) => void;
  onShowWizard: () => void;
  onSubmitProject: () => void;
}) {
  return (
    <main className="home-screen">
      <section className="home-main">
        <div>
          <img className="brand-logo home-logo" src="/logo.png" alt="Tangible Studio" />
          <p>Open a folder, create a project, or start from the command bar.</p>
        </div>
        <div className="home-actions">
          <button className="primary home-button" onClick={onOpenFolder}>
            <FolderOpen size={17} /> Open Folder
          </button>
          <button className="home-button" onClick={onShowWizard}>
            <Plus size={17} /> Create New Project
          </button>
        </div>
        <section className="home-news">
          <h2>News</h2>
          <p>News goes here</p>
        </section>
      </section>
      {showWizard && (
        <section className="project-wizard">
          <h2>New Project</h2>
          <label>
            Project name
            <input value={project.name} onChange={(event) => onProject({ ...project, name: event.target.value })} />
          </label>
          <label>
            Location
            <span className="location-row">
              <input value={project.location} onChange={(event) => onProject({ ...project, location: event.target.value })} />
              <button onClick={onPickLocation}>
                <FolderOpen size={16} />
              </button>
            </span>
          </label>
          <label>
            Language
            <select value={project.language} onChange={(event) => onProject(normalizeProject({ ...project, language: event.target.value }))}>
              {languageOptions.map((language) => (
                <option key={language}>{language}</option>
              ))}
            </select>
          </label>
          {project.language === "Python" && (
            <label>
              Environment
              <select value={project.environment} onChange={(event) => onProject({ ...project, environment: event.target.value })}>
                <option>venv</option>
                <option>Poetry</option>
                <option>Conda</option>
                <option>none</option>
              </select>
            </label>
          )}
          {project.language === "Java" && (
            <label>
              Package manager
              <select value={project.packageManager} onChange={(event) => onProject({ ...project, packageManager: event.target.value })}>
                <option>Maven</option>
                <option>Gradle</option>
              </select>
            </label>
          )}
          <button className="primary" disabled={!project.name.trim() || !project.location.trim()} onClick={onSubmitProject}>
            Create Project
          </button>
        </section>
      )}
    </main>
  );
}

function IconButton({
  active,
  children,
  label,
  onClick
}: {
  active: boolean;
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button className={active ? "active" : ""} title={label} aria-label={label} onClick={onClick}>
      {children}
    </button>
  );
}

function Explorer({
  files,
  openPath,
  onCreateFile,
  onOpen
}: {
  files: FileEntry[];
  openPath: string;
  onCreateFile: (path: string) => void;
  onOpen: (path: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [path, setPath] = useState("");

  function submitNewFile() {
    if (!path.trim()) return;
    onCreateFile(path);
    setPath("");
    setCreating(false);
  }

  return (
    <>
      <div className="sidebar-heading">
        <h2>Explorer</h2>
        <button title="New File" aria-label="New File" onClick={() => setCreating((value) => !value)}>
          <Plus size={15} />
        </button>
      </div>
      {creating && (
        <div className="new-file-row">
          <input
            autoFocus
            placeholder="path/to/file.ts"
            value={path}
            onChange={(event) => setPath(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") submitNewFile();
              if (event.key === "Escape") setCreating(false);
            }}
          />
          <button title="Create File" onClick={submitNewFile}>
            <Check size={14} />
          </button>
        </div>
      )}
      <div className="tree">{files.map((file) => <TreeItem entry={file} key={file.path} openPath={openPath} onOpen={onOpen} />)}</div>
    </>
  );
}

function TreeItem({ entry, openPath, onOpen }: { entry: FileEntry; openPath: string; onOpen: (path: string) => void }) {
  const [expanded, setExpanded] = useState(true);
  if (entry.is_dir) {
    return (
      <div>
        <button className="tree-row" onClick={() => setExpanded((value) => !value)}>
          {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          <Folder size={15} /> {entry.name}
        </button>
        {expanded && <div className="tree-nest">{entry.children?.map((child) => <TreeItem key={child.path} entry={child} openPath={openPath} onOpen={onOpen} />)}</div>}
      </div>
    );
  }
  return (
    <button className={openPath === entry.path ? "tree-row selected" : "tree-row"} onClick={() => onOpen(entry.path)}>
      <span />
      <FileIcon path={entry.path} /> {entry.name}
    </button>
  );
}

function FileIcon({ path }: { path: string }) {
  const lower = path.toLowerCase();
  if (lower.endsWith(".json") || lower.endsWith("package-lock.json")) return <FileJson className="file-icon json" size={15} />;
  if (lower.endsWith(".md") || lower.endsWith(".txt")) return <FileText className="file-icon markdown" size={15} />;
  if (lower.endsWith(".css") || lower.endsWith(".scss")) return <Hash className="file-icon style" size={15} />;
  if (lower.endsWith(".rs")) return <Code2 className="file-icon rust" size={15} />;
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return <Code2 className="file-icon ts" size={15} />;
  if (lower.endsWith(".js") || lower.endsWith(".jsx")) return <Code2 className="file-icon js" size={15} />;
  if (lower.endsWith(".py")) return <Code2 className="file-icon py" size={15} />;
  if (lower.endsWith(".java") || lower.endsWith(".kt")) return <Code2 className="file-icon java" size={15} />;
  if (lower.endsWith(".go")) return <Code2 className="file-icon go" size={15} />;
  return <File className="file-icon generic" size={15} />;
}

function SearchPane({ files, onOpen }: { files: FileEntry[]; onOpen: (path: string) => void }) {
  const [query, setQuery] = useState("");
  const matches = files.filter((file) => file.path.toLowerCase().includes(query.toLowerCase()));
  return (
    <>
      <h2>Search</h2>
      <input className="side-input" placeholder="Find files" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="result-list">
        {matches.map((file) => (
          <button key={file.path} onClick={() => onOpen(file.path)}>
            <FileIcon path={file.path} /> {file.path}
          </button>
        ))}
      </div>
    </>
  );
}

function DebugPane({ debugging, breakpoints, onToggle }: { debugging: boolean; breakpoints: number[]; onToggle: () => void }) {
  return (
    <>
      <h2>Run And Debug</h2>
      <button className="primary" onClick={onToggle}>
        {debugging ? <Square size={16} /> : <Play size={16} />}
        {debugging ? "Stop" : "Start"} Debugging
      </button>
      <section className="side-section">
        <h3>Breakpoints</h3>
        {breakpoints.map((line) => (
          <p key={line}>Line {line}</p>
        ))}
      </section>
      <section className="side-section">
        <h3>Call Stack</h3>
        <p>{debugging ? "main > render > update" : "No active session"}</p>
      </section>
      <section className="side-section">
        <h3>Variables</h3>
        <p>theme: active</p>
        <p>dirty: tracked</p>
      </section>
    </>
  );
}

function AgentPane({
  agent,
  agentLog,
  task,
  onAgent,
  onPermission,
  onRun,
  onTask
}: {
  agent: AgentConfig;
  agentLog: string[];
  task: string;
  onAgent: (agent: AgentConfig) => void;
  onPermission: (key: AgentPermissionKey, enabled: boolean) => void;
  onRun: (template?: string) => void;
  onTask: (task: string) => void;
}) {
  const enabledCount = agent.permissions.filter((permission) => permission.enabled).length;

  return (
    <>
      <div className="sidebar-heading">
      <h2>Assistant</h2>
      <Bot size={16} />
      </div>
      <section className="agent-hero">
        <strong>{agent.enabled ? "Agent online" : "Agent paused"}</strong>
        <span>{enabledCount} permissions granted</span>
      </section>
      <label className="agent-task">
        Request
        <textarea value={task} onChange={(event) => onTask(event.target.value)} />
      </label>
      <button className="primary" onClick={() => onRun()}>
        <WandSparkles size={16} /> Create Plan
      </button>
      <section className="side-section agent-actions">
        <h3>Workflows</h3>
        {[
          "AI app starter with auth, API routes, evals, and deployment notes.",
          "RAG pipeline with ingestion, citations, and review states.",
          "Tool-using agent service with permissions, logs, retries, and tests.",
          "Prompt versions, evals, telemetry, and failure analysis."
        ].map((item) => (
          <button key={item} onClick={() => onRun(item)}>
            {item}
          </button>
        ))}
      </section>
      <section className="side-section">
        <h3>Permissions</h3>
        <div className="permission-list">
          {agent.permissions.map((permission) => (
            <label className={`permission-card ${permission.risk}`} key={permission.key}>
              <span>
                <strong>{permission.label}</strong>
                <small>{permission.description}</small>
              </span>
              <input
                type="checkbox"
                checked={permission.enabled}
                onChange={(event) => onPermission(permission.key, event.target.checked)}
              />
            </label>
          ))}
        </div>
      </section>
      <section className="side-section">
        <h3>Audit Trail</h3>
        <div className="agent-log">
          {agentLog.map((line, index) => (
            <p key={`${line}-${index}`}>{line}</p>
          ))}
        </div>
      </section>
      <section className="side-section">
        <h3>Control</h3>
        <label>
          Mode
          <select value={agent.mode} onChange={(event) => onAgent({ ...agent, mode: event.target.value as AgentConfig["mode"] })}>
            <option>Ask</option>
            <option>Plan</option>
            <option>Autopilot</option>
          </select>
        </label>
        <label className="toggle-row">
          <span>Enable agent</span>
          <input type="checkbox" checked={agent.enabled} onChange={(event) => onAgent({ ...agent, enabled: event.target.checked })} />
        </label>
      </section>
    </>
  );
}

function SettingsPane({
  agent,
  aiTraining,
  theme,
  themes,
  uiConfig,
  onAgent,
  onAITraining,
  onTheme,
  onUIConfig
}: {
  agent: AgentConfig;
  aiTraining: AITrainingConfig;
  theme: Theme;
  themes: Theme[];
  uiConfig: UIConfig;
  onAgent: (agent: AgentConfig) => void;
  onAITraining: (config: AITrainingConfig) => void;
  onTheme: (theme: Theme) => void;
  onUIConfig: (config: UIConfig) => void;
}) {
  const [section, setSection] = useState<"Appearance" | "Assistant" | "Compute">("Appearance");
  const maxThreads = Math.max(1, navigator.hardwareConcurrency || 4);
  const aggressive = aiTraining.threadBudget >= maxThreads || aiTraining.memoryBudgetGb >= 16;
  const activeProvider = getAIProvider(agent.modelProvider);

  return (
    <>
      <h2>Settings</h2>
      <div className="settings-tabs">
        {(["Appearance", "Assistant", "Compute"] as const).map((item) => (
          <button className={section === item ? "active" : ""} key={item} onClick={() => setSection(item)}>
            {item === "Appearance" && <LayoutDashboard size={14} />}
            {item === "Assistant" && <Bot size={14} />}
            {item === "Compute" && <Cpu size={14} />}
            {item}
          </button>
        ))}
      </div>

      {section === "Appearance" && (
        <>
          <section className="side-section">
            <h3>Theme</h3>
            <div className="theme-list">
              {themes.map((item) => (
                <button className={theme.name === item.name ? "theme-option active" : "theme-option"} key={item.name} onClick={() => onTheme(item)}>
                  {item.mode === "dark" ? <Moon size={15} /> : <Sun size={15} />}
                  <span>{item.name}</span>
                  {theme.name === item.name && <Check size={15} />}
                </button>
              ))}
            </div>
          </section>
          <section className="side-section">
            <h3>Interface</h3>
            <label>
              Density
              <select value={uiConfig.density} onChange={(event) => onUIConfig({ ...uiConfig, density: event.target.value as UIConfig["density"] })}>
                <option>Compact</option>
                <option>Comfortable</option>
                <option>Spacious</option>
              </select>
            </label>
            <label>
              Editor font: {uiConfig.editorFontSize}px
              <input type="range" min="11" max="20" value={uiConfig.editorFontSize} onChange={(event) => onUIConfig({ ...uiConfig, editorFontSize: Number(event.target.value) })} />
            </label>
            <label>
              Terminal font: {uiConfig.terminalFontSize}px
              <input type="range" min="11" max="20" value={uiConfig.terminalFontSize} onChange={(event) => onUIConfig({ ...uiConfig, terminalFontSize: Number(event.target.value) })} />
            </label>
            <label>
              Sidebar
              <select value={uiConfig.sidebarPosition} onChange={(event) => onUIConfig({ ...uiConfig, sidebarPosition: event.target.value as UIConfig["sidebarPosition"] })}>
                <option>Left</option>
                <option>Right</option>
              </select>
            </label>
            <label className="toggle-row">
              <span>Animations</span>
              <input type="checkbox" checked={uiConfig.animations} onChange={(event) => onUIConfig({ ...uiConfig, animations: event.target.checked })} />
            </label>
          </section>
          <section className="side-section swatches">
            <h3>Palette</h3>
            {["accent", "keyword", "string", "number", "comment"].map((key) => (
              <label key={key}>
                <Palette size={14} />
                {key}
                <input type="color" value={theme[key as keyof Theme] as string} onChange={(event) => onTheme({ ...theme, [key]: event.target.value, name: "Custom" })} />
              </label>
            ))}
          </section>
        </>
      )}

      {section === "Assistant" && (
        <section className="side-section">
          <h3>Defaults</h3>
          <label>
            Provider
            <select
              value={agent.modelProvider}
              onChange={(event) => {
                const provider = getAIProvider(event.target.value as AgentConfig["modelProvider"]);
                onAgent({ ...agent, modelProvider: provider.id, modelName: provider.defaultModel });
              }}
            >
              {AI_MODEL_PROVIDERS.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Model
            <input className="side-input" value={agent.modelName} onChange={(event) => onAgent({ ...agent, modelName: event.target.value })} />
          </label>
          <label>
            Context
            <select value={agent.contextStrategy} onChange={(event) => onAgent({ ...agent, contextStrategy: event.target.value as AgentConfig["contextStrategy"] })}>
              <option>Focused file</option>
              <option>Open files</option>
              <option>Workspace map</option>
            </select>
          </label>
          <label>
            Max steps: {agent.maxSteps}
            <input type="range" min="1" max="24" value={agent.maxSteps} onChange={(event) => onAgent({ ...agent, maxSteps: Number(event.target.value) })} />
          </label>
          <div className="provider-card">
            <strong>{activeProvider.label}</strong>
            <span>Base URL: {activeProvider.baseUrl}</span>
            <span>API key: {activeProvider.apiKeyEnv}</span>
            <span>{activeProvider.supportsTools ? "Tool calling supported" : "Tool calling not declared"}</span>
          </div>
        </section>
      )}

      {section === "Compute" && (
        <section className="side-section ai-training">
          <h3>AI Training</h3>
        <label className="toggle-row">
          <span>Enable native training</span>
          <input
            type="checkbox"
            checked={aiTraining.enabled}
            onChange={(event) => onAITraining({ ...aiTraining, enabled: event.target.checked })}
          />
        </label>
        <label>
          Backend
          <select
            value={aiTraining.backend}
            onChange={(event) => onAITraining({ ...aiTraining, backend: event.target.value as AITrainingConfig["backend"] })}
          >
            <option>Hybrid</option>
            <option>Rust</option>
            <option>C</option>
          </select>
        </label>
        <label>
          Threads: {aiTraining.threadBudget} / {maxThreads}
          <input
            type="range"
            min="1"
            max={maxThreads}
            value={aiTraining.threadBudget}
            onChange={(event) => onAITraining({ ...aiTraining, threadBudget: Number(event.target.value) })}
          />
        </label>
        <label>
          RAM budget: {aiTraining.memoryBudgetGb} GB
          <input
            type="range"
            min="1"
            max="32"
            value={aiTraining.memoryBudgetGb}
            onChange={(event) => onAITraining({ ...aiTraining, memoryBudgetGb: Number(event.target.value) })}
          />
        </label>
        <label>
          Precision
          <select
            value={aiTraining.precision}
            onChange={(event) => onAITraining({ ...aiTraining, precision: event.target.value as AITrainingConfig["precision"] })}
          >
            <option>bf16</option>
            <option>fp32</option>
            <option>int8</option>
          </select>
        </label>
        <button
          className="secondary-action"
          onClick={() =>
            onAITraining({
              ...aiTraining,
              enabled: true,
              backend: "Hybrid",
              threadBudget: maxThreads,
              memoryBudgetGb: 32
            })
          }
        >
          Max Safe
        </button>
        {aggressive && (
          <p className="warning-text">
            Aggressive budgets can make the machine sluggish. The IDE stores this plan, but native training runners should still enforce OS-safe caps.
          </p>
        )}
        </section>
      )}
    </>
  );
}

function Terminal({
  input,
  suggestions,
  onInput
}: {
  input: string;
  suggestions: string[];
  onInput: (value: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const inputRef = useRef("");
  const suggestionsRef = useRef(suggestions);
  const acceptSuggestionRef = useRef<(suggestion: string) => void>(() => {});

  useEffect(() => {
    inputRef.current = input;
  }, [input]);

  useEffect(() => {
    if (!hostRef.current) return;
    const terminal = new XTerm({
      allowProposedApi: false,
      cursorBlink: true,
      convertEol: true,
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
      fontSize: Number.parseInt(getComputedStyle(document.documentElement).getPropertyValue("--terminal-font-size"), 10) || 13,
      rows: 24,
      cols: 100,
      theme: {
        background: getComputedStyle(document.documentElement).getPropertyValue("--panel").trim(),
        foreground: getComputedStyle(document.documentElement).getPropertyValue("--text").trim(),
        cursor: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(),
        selectionBackground: "rgba(78, 161, 255, 0.32)"
      }
    });
    xtermRef.current = terminal;
    terminal.open(hostRef.current);
    terminal.write(inTauri ? "" : "Browser preview mode. Run the desktop app for your real shell.\r\n$ ");
    resizeTerminal(24, 100).catch(() => undefined);

    terminal.attachCustomKeyEventHandler((event) => {
      if (event.type !== "keydown") return true;
      if (event.key === "Tab" && suggestionsRef.current[0]) {
        event.preventDefault();
        acceptSuggestion(suggestionsRef.current[0]);
        return false;
      }
      return true;
    });

    const dataDisposable = terminal.onData((data) => {
      if (data === "\r") {
        onInput("");
        inputRef.current = "";
        if (inTauri) {
          writeTerminal(data).catch(() => undefined);
        } else {
          terminal.write("\r\n$ ");
        }
        return;
      }
      if (data === "\u007F") {
        inputRef.current = inputRef.current.slice(0, -1);
        onInput(inputRef.current);
        if (inTauri) writeTerminal(data).catch(() => undefined);
        return;
      }
      if (/^[\x20-\x7E]+$/.test(data)) {
        inputRef.current += data;
        onInput(inputRef.current);
      }
      if (inTauri) {
        writeTerminal(data).catch(() => undefined);
      } else {
        terminal.write(data);
      }
    });

    let unlisten = () => {};
    if (inTauri) {
      onTerminalOutput((chunk) => terminal.write(chunk)).then((cleanup) => {
        unlisten = cleanup;
      });
    }

    function acceptSuggestion(suggestion: string) {
      const current = inputRef.current;
      if (!suggestion.startsWith(current)) return;
      const rest = suggestion.slice(current.length);
      inputRef.current = suggestion;
      onInput(suggestion);
      if (inTauri) {
        writeTerminal(rest).catch(() => undefined);
      } else {
        terminal.write(rest);
      }
    }

    acceptSuggestionRef.current = acceptSuggestion;

    return () => {
      dataDisposable.dispose();
      unlisten();
      terminal.dispose();
      xtermRef.current = null;
    };
  }, [onInput]);

  useEffect(() => {
    suggestionsRef.current = suggestions;
  }, [suggestions]);

  return (
    <div className="terminal">
      <div ref={hostRef} className="terminal-screen" />
      {suggestions[0] && input.trim() && <span className="terminal-ghost">{suggestions[0].slice(input.length)}</span>}
      {suggestions.length > 0 && input.trim() && (
        <div className="suggestions terminal-suggestions">
          {suggestions.map((item) => (
            <button key={item} onMouseDown={(event) => event.preventDefault()} onClick={() => acceptSuggestionRef.current(item)}>
              {item}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function DebugConsole({ debugging, openPath, breakpoints }: { debugging: boolean; openPath: string; breakpoints: number[] }) {
  return (
    <div className="debug-console">
      <p>{debugging ? `Paused in ${openPath}` : "Debugger idle"}</p>
      <p>Breakpoints: {breakpoints.length ? breakpoints.join(", ") : "none"}</p>
      <p>Watch: editor.language = {languageFromPath(openPath)}</p>
    </div>
  );
}

function getEditorSuggestions(code: string, cursor: number) {
  const token = code.slice(0, cursor).match(/[A-Za-z_][A-Za-z0-9_]*$/)?.[0] ?? "";
  if (token.length < 2) return [];
  return languageWords.filter((word) => word.startsWith(token) && word !== token).slice(0, 6);
}

function safeParse(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function hydrateAgent(saved: Partial<AgentConfig>): AgentConfig {
  const savedPermissions = new Map((saved.permissions ?? []).map((permission) => [permission.key, permission.enabled]));
  const rawProvider = saved.modelProvider as string | undefined;
  const provider =
    rawProvider === "OpenAI-compatible"
      ? "openai-compatible"
      : rawProvider === "Local"
        ? "ollama"
        : rawProvider === "Custom"
          ? "custom"
          : saved.modelProvider;
  const activeProvider = getAIProvider(provider ?? defaultAgent.modelProvider);
  return {
    ...defaultAgent,
    ...saved,
    modelProvider: activeProvider.id,
    modelName: saved.modelName || activeProvider.defaultModel,
    permissions: defaultAgentPermissions.map((permission) => ({
      ...permission,
      enabled: savedPermissions.has(permission.key) ? Boolean(savedPermissions.get(permission.key)) : permission.enabled
    }))
  };
}

function normalizeProject(project: ProjectConfig): ProjectConfig {
  const language = project.language;
  let environment = project.environment;
  let packageManager = project.packageManager;
  if (language === "Python" && environment === "none") environment = "venv";
  if (language === "Java" && !["Maven", "Gradle"].includes(packageManager)) packageManager = "Maven";
  if (language === "Rust") packageManager = "Cargo";
  if (language === "TypeScript" || language === "JavaScript" || language === "Tauri + React") packageManager = "npm";
  if (language !== "Python") environment = "none";
  return { ...project, environment, packageManager };
}

function placeCaretAtEnd(element: HTMLElement) {
  const range = document.createRange();
  const selection = window.getSelection();
  range.selectNodeContents(element);
  range.collapse(false);
  selection?.removeAllRanges();
  selection?.addRange(range);
}
