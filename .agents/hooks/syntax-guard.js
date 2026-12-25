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

function shouldSyntaxCheck(filePath, repoRoot) {
  if (!filePath || typeof filePath !== "string") return false;
  if (!filePath.toLowerCase().endsWith(".js")) return false;
  if (!fs.existsSync(filePath)) return false;

  const rel = path.relative(repoRoot, path.resolve(filePath)).replace(/\\/g, "/");
  return (
    rel.startsWith("src/") ||
    rel.startsWith("test/") ||
    rel.startsWith("scripts/") ||
    rel.startsWith(".agents/hooks/")
  );
}

function main() {
  let input = {};
  try {
    const raw = readStdin().trim();
    if (raw) input = JSON.parse(raw);
  } catch {
    process.stdout.write("{}");
    return;
  }

  if (input.error) {
    process.stdout.write("{}");
    return;
  }

  const args = input?.toolCall?.args || {};
  const filePath = args.Path || args.path || args.TargetFile || "";
  const repoRoot = path.resolve(__dirname, "..", "..");

  if (!shouldSyntaxCheck(filePath, repoRoot)) {
    process.stdout.write("{}");
    return;
  }

  try {
    execFileSync(process.execPath, ["--check", filePath], {
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 5000
    });
    process.stdout.write("{}");
  } catch (err) {
    const stderr = String(err.stderr || err.message || "").trim().slice(0, 600);
    process.stdout.write(JSON.stringify({
      overwriteResult: `⚠️ Syntax check failed in ${filePath}:\n${stderr}`
    }));
  }
}

main();
