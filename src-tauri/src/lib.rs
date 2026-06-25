use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::{Read, Write},
    path::{Component, Path, PathBuf},
    process::Command,
    sync::Mutex,
    thread,
};
use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use tauri::{AppHandle, Emitter};

struct AppState {
    root: Mutex<PathBuf>,
    terminal: Mutex<Option<TerminalSession>>,
}

struct TerminalSession {
    child: Box<dyn portable_pty::Child + Send + Sync>,
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
}

#[derive(Serialize)]
struct FileEntry {
    name: String,
    path: String,
    is_dir: bool,
    children: Option<Vec<FileEntry>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectConfig {
    name: String,
    location: String,
    language: String,
    environment: String,
    package_manager: String,
}

fn workspace_root() -> PathBuf {
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    if cwd.file_name().is_some_and(|name| name == "src-tauri") {
        cwd.parent().unwrap_or(&cwd).to_path_buf()
    } else {
        cwd
    }
}

fn clean_relative(path: &str) -> Result<PathBuf, String> {
    let path = Path::new(path);
    if path.is_absolute() {
        return Err("Absolute paths are not allowed".into());
    }

    let mut clean = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => clean.push(part),
            Component::CurDir => {}
            _ => return Err("Path traversal is not allowed".into()),
        }
    }
    Ok(clean)
}

fn resolve_path(root: &Path, path: &str) -> Result<PathBuf, String> {
    Ok(root.join(clean_relative(path)?))
}

fn list_root(root: &Path) -> Result<Vec<FileEntry>, String> {
    let mut entries: Vec<FileEntry> = fs::read_dir(root)
        .map_err(|error| error.to_string())?
        .flatten()
        .filter_map(|item| entry_from_path(root, &item.path(), 0))
        .collect();
    entries.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.cmp(&b.name)));
    Ok(entries)
}

fn entry_from_path(root: &Path, path: &Path, depth: usize) -> Option<FileEntry> {
    let metadata = fs::metadata(path).ok()?;
    let name = path.file_name()?.to_string_lossy().to_string();

    if name == "node_modules" || name == "target" || name == ".git" || name == "dist" {
        return None;
    }

    let relative = path.strip_prefix(root).ok()?.to_string_lossy().to_string();
    if metadata.is_dir() {
        let children = if depth < 3 {
            let mut entries: Vec<FileEntry> = fs::read_dir(path)
                .ok()?
                .flatten()
                .filter_map(|item| entry_from_path(root, &item.path(), depth + 1))
                .collect();
            entries.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.cmp(&b.name)));
            Some(entries)
        } else {
            Some(Vec::new())
        };

        Some(FileEntry {
            name,
            path: relative,
            is_dir: true,
            children,
        })
    } else {
        Some(FileEntry {
            name,
            path: relative,
            is_dir: false,
            children: None,
        })
    }
}

#[tauri::command]
fn list_files(state: tauri::State<AppState>) -> Result<Vec<FileEntry>, String> {
    let root = state.root.lock().map_err(|_| "Workspace lock failed")?;
    list_root(root.as_path())
}

#[tauri::command]
fn set_workspace(state: tauri::State<AppState>, path: String) -> Result<Vec<FileEntry>, String> {
    let target = PathBuf::from(path);
    if !target.is_dir() {
        return Err("Selected path is not a folder".into());
    }
    let mut root = state.root.lock().map_err(|_| "Workspace lock failed")?;
    *root = target;
    list_root(root.as_path())
}

#[tauri::command]
fn read_file(state: tauri::State<AppState>, path: String) -> Result<String, String> {
    let root = state.root.lock().map_err(|_| "Workspace lock failed")?;
    let target = resolve_path(&root, &path)?;
    fs::read_to_string(target).map_err(|error| error.to_string())
}

#[tauri::command]
fn save_file(state: tauri::State<AppState>, path: String, contents: String) -> Result<(), String> {
    let root = state.root.lock().map_err(|_| "Workspace lock failed")?;
    let target = resolve_path(&root, &path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    fs::write(target, contents).map_err(|error| error.to_string())
}

#[tauri::command]
fn run_terminal_command(state: tauri::State<AppState>, command: String) -> Result<String, String> {
    let root = state.root.lock().map_err(|_| "Workspace lock failed")?;
    let output = Command::new("zsh")
        .arg("-lc")
        .arg(command)
        .current_dir(root.as_path())
        .output()
        .map_err(|error| error.to_string())?;

    let mut text = String::new();
    text.push_str(&String::from_utf8_lossy(&output.stdout));
    text.push_str(&String::from_utf8_lossy(&output.stderr));
    if text.trim().is_empty() {
        text.push_str(if output.status.success() {
            "Command finished successfully."
        } else {
            "Command exited without output."
        });
    }
    Ok(text)
}

#[tauri::command]
fn start_terminal(app: AppHandle, state: tauri::State<AppState>) -> Result<(), String> {
    let root = state.root.lock().map_err(|_| "Workspace lock failed")?.clone();
    let mut terminal = state
        .terminal
        .lock()
        .map_err(|_| "Terminal lock failed")?;

    if let Some(session) = terminal.as_mut() {
        if session.child.try_wait().map_err(|error| error.to_string())?.is_none() {
            return Ok(());
        }
    }

    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize {
            rows: 24,
            cols: 100,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|error| error.to_string())?;
    let mut command = CommandBuilder::new("zsh");
    command.arg("-l");
    command.cwd(root);
    command.env("TERM", "xterm-256color");

    let child = pair
        .slave
        .spawn_command(command)
        .map_err(|error| error.to_string())?;
    let reader = pair.master.try_clone_reader().map_err(|error| error.to_string())?;
    let writer = pair.master.take_writer().map_err(|error| error.to_string())?;
    spawn_pty_reader(app, reader);

    *terminal = Some(TerminalSession {
        child,
        master: pair.master,
        writer,
    });
    Ok(())
}

fn spawn_pty_reader<R>(app: AppHandle, mut reader: R)
where
    R: Read + Send + 'static,
{
    thread::spawn(move || {
        let mut buffer = [0_u8; 4096];
        loop {
            match reader.read(&mut buffer) {
                Ok(0) => break,
                Ok(bytes) => {
                    let text = String::from_utf8_lossy(&buffer[..bytes]).to_string();
                    let _ = app.emit("terminal-output", text);
                }
                Err(_) => break,
            }
        }
    });
}

#[tauri::command]
fn write_terminal(state: tauri::State<AppState>, data: String) -> Result<(), String> {
    let mut terminal = state
        .terminal
        .lock()
        .map_err(|_| "Terminal lock failed")?;
    if terminal.is_none() {
        return Err("Terminal is not connected".into());
    }
    let session = terminal.as_mut().ok_or("Terminal is not connected")?;
    session
        .writer
        .write_all(data.as_bytes())
        .map_err(|error| error.to_string())?;
    session.writer.flush().map_err(|error| error.to_string())
}

#[tauri::command]
fn resize_terminal(state: tauri::State<AppState>, rows: u16, cols: u16) -> Result<(), String> {
    let mut terminal = state
        .terminal
        .lock()
        .map_err(|_| "Terminal lock failed")?;
    if let Some(session) = terminal.as_mut() {
        session
            .master
            .resize(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn create_project(state: tauri::State<AppState>, config: ProjectConfig) -> Result<Vec<FileEntry>, String> {
    let safe_name = config
        .name
        .trim()
        .chars()
        .map(|ch| if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' { ch } else { '-' })
        .collect::<String>();
    if safe_name.is_empty() {
        return Err("Project name is required".into());
    }

    let project_dir = PathBuf::from(&config.location).join(&safe_name);
    fs::create_dir_all(&project_dir).map_err(|error| error.to_string())?;
    scaffold_project(&project_dir, &safe_name, &config)?;

    let mut root = state.root.lock().map_err(|_| "Workspace lock failed")?;
    *root = project_dir;
    list_root(root.as_path())
}

fn scaffold_project(project_dir: &Path, name: &str, config: &ProjectConfig) -> Result<(), String> {
    let lang = config.language.as_str();
    let readme = format!(
        "# {name}\n\nLanguage: {}\nEnvironment: {}\nPackage manager: {}\n",
        config.language, config.environment, config.package_manager
    );
    fs::write(project_dir.join("README.md"), readme).map_err(|error| error.to_string())?;

    match lang {
        "Rust" => {
            fs::create_dir_all(project_dir.join("src")).map_err(|error| error.to_string())?;
            fs::write(
                project_dir.join("Cargo.toml"),
                format!("[package]\nname = \"{}\"\nversion = \"0.1.0\"\nedition = \"2021\"\n", name),
            )
            .map_err(|error| error.to_string())?;
            fs::write(project_dir.join("src/main.rs"), "fn main() {\n    println!(\"Hello from Rust\");\n}\n")
                .map_err(|error| error.to_string())?;
        }
        "Python" => {
            fs::write(project_dir.join("main.py"), "def main():\n    print(\"Hello from Python\")\n\nif __name__ == \"__main__\":\n    main()\n")
                .map_err(|error| error.to_string())?;
            if config.environment == "venv" {
                fs::write(project_dir.join("requirements.txt"), "").map_err(|error| error.to_string())?;
            } else {
                fs::write(project_dir.join("pyproject.toml"), "[project]\nname = \"app\"\nversion = \"0.1.0\"\n")
                    .map_err(|error| error.to_string())?;
            }
        }
        "Java" => {
            let src = project_dir.join("src/main/java/app");
            fs::create_dir_all(&src).map_err(|error| error.to_string())?;
            fs::write(src.join("Main.java"), "package app;\n\npublic class Main {\n  public static void main(String[] args) {\n    System.out.println(\"Hello from Java\");\n  }\n}\n")
                .map_err(|error| error.to_string())?;
            if config.package_manager == "Gradle" {
                fs::write(project_dir.join("build.gradle"), "plugins { id 'application' }\n\napplication { mainClass = 'app.Main' }\n")
                    .map_err(|error| error.to_string())?;
            } else {
                fs::write(project_dir.join("pom.xml"), "<project><modelVersion>4.0.0</modelVersion><groupId>app</groupId><artifactId>app</artifactId><version>0.1.0</version></project>\n")
                    .map_err(|error| error.to_string())?;
            }
        }
        "Go" => {
            fs::write(project_dir.join("go.mod"), format!("module {}\n\ngo 1.22\n", name)).map_err(|error| error.to_string())?;
            fs::write(project_dir.join("main.go"), "package main\n\nimport \"fmt\"\n\nfunc main() {\n    fmt.Println(\"Hello from Go\")\n}\n")
                .map_err(|error| error.to_string())?;
        }
        "C#" => {
            fs::write(project_dir.join("Program.cs"), "Console.WriteLine(\"Hello from C#\");\n").map_err(|error| error.to_string())?;
        }
        _ => {
            fs::write(project_dir.join("main.txt"), "Start building here.\n").map_err(|error| error.to_string())?;
        }
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState {
            root: Mutex::new(workspace_root()),
            terminal: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            create_project,
            list_files,
            read_file,
            resize_terminal,
            set_workspace,
            save_file,
            run_terminal_command,
            start_terminal,
            write_terminal
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
