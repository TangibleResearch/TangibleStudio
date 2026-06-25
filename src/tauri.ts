import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { FileEntry, ProjectConfig } from "./types";

const inTauri = "__TAURI_INTERNALS__" in window;

const demoFiles: FileEntry[] = [
  {
    name: "src",
    path: "src",
    is_dir: true,
    children: [
      { name: "main.rs", path: "src/main.rs", is_dir: false },
      { name: "app.tsx", path: "src/app.tsx", is_dir: false }
    ]
  },
  { name: "README.md", path: "README.md", is_dir: false }
];

const demoContents: Record<string, string> = {
  "src/main.rs": `fn main() {
    let greeting = "Welcome to your workspace";
    println!("{}", greeting);
}`,
  "src/app.tsx": `import React from "react";

export function App() {
  return <main>Ship something useful.</main>;
}`,
  "README.md": `# Tangible Studio

A small VS Code-inspired Tauri workspace.`
};

export async function listFiles(): Promise<FileEntry[]> {
  if (!inTauri) return demoFiles;
  return invoke<FileEntry[]>("list_files");
}

export async function setWorkspace(path: string): Promise<FileEntry[]> {
  if (!inTauri) return demoFiles;
  return invoke<FileEntry[]>("set_workspace", { path });
}

export async function readFile(path: string): Promise<string> {
  if (!inTauri) return demoContents[path] ?? "";
  return invoke<string>("read_file", { path });
}

export async function saveFile(path: string, contents: string): Promise<void> {
  if (!inTauri) {
    demoContents[path] = contents;
    return;
  }
  return invoke("save_file", { path, contents });
}

export async function createProject(config: ProjectConfig): Promise<FileEntry[]> {
  if (!inTauri) return demoFiles;
  return invoke<FileEntry[]>("create_project", { config });
}

export async function startTerminal(): Promise<void> {
  if (!inTauri) return;
  return invoke("start_terminal");
}

export async function writeTerminal(data: string): Promise<void> {
  if (!inTauri) return;
  return invoke("write_terminal", { data });
}

export async function resizeTerminal(rows: number, cols: number): Promise<void> {
  if (!inTauri) return;
  return invoke("resize_terminal", { rows, cols });
}

export async function onTerminalOutput(callback: (chunk: string) => void): Promise<() => void> {
  if (!inTauri) return () => {};
  const unlisten = await listen<string>("terminal-output", (event) => callback(event.payload));
  return unlisten;
}

export async function runTerminal(command: string): Promise<string> {
  if (!inTauri) {
    return `$ ${command}\nBrowser preview mode: terminal commands run inside the desktop app.`;
  }
  return invoke<string>("run_terminal_command", { command });
}
