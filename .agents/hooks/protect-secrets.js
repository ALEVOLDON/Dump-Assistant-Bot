const fs = require("fs");
const path = require("path");

function readStdin() {
  try {
    return fs.readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

function isProtectedSecretOrStatePath(targetPath) {
  if (!targetPath || typeof targetPath !== "string") return null;
  const normalized = targetPath.replace(/\\/g, "/");
  const base = path.posix.basename(normalized).toLowerCase();

  // Block accidental edits to live .env files (allow .env.example)
  if ((base === ".env" || base.startsWith(".env.")) && base !== ".env.example") {
    return `Modifying live environment file (${base}) requires explicit confirmation.`;
  }

  // Block accidental direct edits to runtime state/cache JSON files under data/
  if (/(?:^|\/)data\/(?:state|posts|queue)\.json$/i.test(normalized)) {
    return `Modifying runtime persistence file (${normalized}) requires explicit confirmation.`;
  }

  return null;
}

function checkCommandLine(cmd) {
  if (!cmd || typeof cmd !== "string") return null;

  const denyPatterns = [
    { re: /\bgit\s+push\b[^\n]*\s(?:--force|-f|--force-with-lease)\b/i, reason: "Force-pushing to git is blocked by workspace safety hook." },
    { re: /\bgit\s+reset\s+--hard\b/i, reason: "git reset --hard is blocked by workspace safety hook." },
    { re: /\bgit\s+clean\b[^\n]*-[a-z]*f/i, reason: "git clean -f is blocked by workspace safety hook." }
  ];

  for (const { re, reason } of denyPatterns) {
    if (re.test(cmd)) {
      return { decision: "deny", reason };
    }
  }

  // Ask before printing real .env contents to terminal output
  if (/(?:cat|type|Get-Content|gc)\s+[^\n]*\.env(?!\.example)\b/i.test(cmd)) {
    return { decision: "ask", reason: "Reading live .env secrets in terminal requires confirmation." };
  }

  return null;
}

function main() {
  let input = {};
  try {
    const raw = readStdin().trim();
    if (raw) input = JSON.parse(raw);
  } catch {
    process.stdout.write(JSON.stringify({ decision: "allow" }));
    return;
  }

  const toolName = String(input?.toolCall?.name || "").toLowerCase();
  const args = input?.toolCall?.args || {};

  if (toolName === "write_file" || toolName === "edit_file") {
    const filePath = args.Path || args.path || args.TargetFile || "";
    const reason = isProtectedSecretOrStatePath(filePath);
    if (reason) {
      process.stdout.write(JSON.stringify({ decision: "ask", reason }));
      return;
    }
  }

  if (toolName === "run_command") {
    const cmd = args.CommandLine || args.commandLine || args.command || "";
    const verdict = checkCommandLine(cmd);
    if (verdict) {
      process.stdout.write(JSON.stringify(verdict));
      return;
    }
  }

  process.stdout.write(JSON.stringify({ decision: "allow" }));
}

main();
