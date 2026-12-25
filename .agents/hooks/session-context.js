const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

function readStdin() {
  try {
    return fs.readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

function main() {
  let input = {};
  try {
    const raw = readStdin().trim();
    if (raw) input = JSON.parse(raw);
  } catch {}

  const repoRoot = path.resolve(__dirname, "..", "..");
  let version = "unknown";
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
    version = pkg.version || version;
  } catch {}

  let branch = "";
  let head = "";
  try {
    branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repoRoot, encoding: "utf8", timeout: 3000 }).trim();
    head = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repoRoot, encoding: "utf8", timeout: 3000 }).trim();
  } catch {}

  const gitInfo = branch && head ? `${branch}@${head}` : "git unavailable";
  const message = [
    `[Workspace Context] Dump Assistant Bot v${version} (${gitInfo}).`,
    "Project memory: .agents/memory.md | Rules: AGENTS.md & .agents/rules/ | Skills: verify-project, telegram-publishing-flow, security-audit-checklist, release-bot.",
    "Verify backend changes with `npm run check` and `npm test`; verify frontend changes with `npm run build-site`."
  ].join("\n");

  process.stdout.write(JSON.stringify({
    injectSteps: [
      {
        systemMessage: {
          systemMessage: message
        }
      }
    ]
  }));
}

main();
