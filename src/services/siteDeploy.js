const { execFile } = require("child_process");
const { promisify } = require("util");
const path = require("path");
const { logger } = require("../core/logger");

const execFileAsync = promisify(execFile);
const GIT_TIMEOUT_MS = 60_000;

let deployChain = Promise.resolve();

async function runDeployWebsiteFile(config, absoluteFilePath) {
  const repoPath = path.resolve(config.websiteRepoPath);
  const relativePath = path.relative(repoPath, path.resolve(absoluteFilePath)).replace(/\\/g, "/");

  if (!relativePath || path.isAbsolute(relativePath) || relativePath === ".." || relativePath.startsWith("../")) {
    throw new Error("Media file is outside WEBSITE_REPO_PATH");
  }

  logger.info(`[Deploy] Staging ${relativePath} in website repo...`);

  try {
    await execFileAsync("git", ["--version"], { timeout: 10_000 });
  } catch {
    throw new Error("Git is not available in PATH");
  }

  await execFileAsync("git", ["add", "--", relativePath], { cwd: repoPath, timeout: GIT_TIMEOUT_MS });

  const { stdout } = await execFileAsync("git", ["status", "--porcelain", "--", relativePath], {
    cwd: repoPath,
    encoding: "utf8",
    timeout: GIT_TIMEOUT_MS
  });

  if (!stdout.trim()) {
    logger.info("[Deploy] Media file already committed, skipping push");
    return { pushed: false };
  }

  await execFileAsync("git", ["commit", "--only", "-m", "media: add telegram post asset", "--", relativePath], {
    cwd: repoPath,
    timeout: GIT_TIMEOUT_MS
  });
  await execFileAsync("git", ["push"], { cwd: repoPath, timeout: GIT_TIMEOUT_MS });
  logger.info("[Deploy] Media pushed to website repo; Vercel redeploy started");

  return { pushed: true };
}

function deployWebsiteFile(config, absoluteFilePath) {
  const task = deployChain.then(
    () => runDeployWebsiteFile(config, absoluteFilePath),
    () => runDeployWebsiteFile(config, absoluteFilePath)
  );
  deployChain = task.catch(() => {});
  return task;
}

module.exports = { deployWebsiteFile };