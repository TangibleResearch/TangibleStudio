const escapeHtml = (input: string) =>
  input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const tokenPattern =
  /(\/\/.*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|if|else|for|while|class|import|from|export|async|await|try|catch|throw|new|fn|pub|struct|enum|impl|use|mod|match|Some|None|Ok|Err|trait|type|interface|extends|def|print)\b|\b\d+(?:\.\d+)?\b)/g;

export function highlight(code: string) {
  return escapeHtml(code).replace(tokenPattern, (token: string) => {
    if (token.startsWith("//") || token.startsWith("/*")) {
      return `<span class="tok-comment">${token}</span>`;
    }
    if (/^["'`]/.test(token)) return `<span class="tok-string">${token}</span>`;
    if (/^\d/.test(token)) return `<span class="tok-number">${token}</span>`;
    return `<span class="tok-keyword">${token}</span>`;
  });
}

export function languageFromPath(path: string) {
  if (path.endsWith(".rs")) return "Rust";
  if (path.endsWith(".tsx") || path.endsWith(".ts")) return "TypeScript";
  if (path.endsWith(".jsx") || path.endsWith(".js")) return "JavaScript";
  if (path.endsWith(".json")) return "JSON";
  if (path.endsWith(".md")) return "Markdown";
  if (path.endsWith(".css")) return "CSS";
  return "Plain Text";
}
