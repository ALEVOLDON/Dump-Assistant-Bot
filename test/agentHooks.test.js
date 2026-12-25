const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const REPO_ROOT = path.resolve(__dirname, "..");
const AGENTS_DIR = path.join(REPO_ROOT, ".agents");

function runHook(scriptName, payload) {
  const stdout = execFileSync(process.execPath, [path.join(".", "hooks", scriptName)], {
    cwd: AGENTS_DIR,
    input: JSON.stringify(payload),
    encoding: "utf8",
    timeout: 5000
  });
  return JSON.parse(stdout);
}

describe("Workspace Agent Customizations & Hooks", () => {
  it("parses .agents/hooks.json and verifies all hook commands exist", () => {
    const hooksConfig = JSON.parse(fs.readFileSync(path.join(AGENTS_DIR, "hooks.json"), "utf8"));
    assert.ok(hooksConfig["session-context"]?.SessionStart?.length > 0);
    assert.ok(hooksConfig["protect-secrets"]?.PreToolUse?.length > 0);
    assert.ok(hooksConfig["syntax-guard"]?.PostToolUse?.length > 0);

    for (const file of ["session-context.js", "protect-secrets.js", "syntax-guard.js"]) {
      assert.ok(fs.existsSync(path.join(AGENTS_DIR, "hooks", file)), `Missing hook script ${file}`);
    }
  });

  it("session-context hook emits valid SessionStart injectSteps JSON", () => {
    const res = runHook("session-context.js", { hookEventName: "SessionStart" });
    assert.ok(Array.isArray(res.injectSteps));
    assert.equal(res.injectSteps.length, 1);
    const msg = res.injectSteps[0]?.systemMessage?.systemMessage || "";
    assert.match(msg, /Dump Assistant Bot/);
    assert.match(msg, /\.agents\/memory\.md/);
  });

  it("protect-secrets hook guards .env, data/*.json, and destructive git commands while allowing normal edits", () => {
    const envEdit = runHook("protect-secrets.js", {
      toolCall: { name: "edit_file", args: { Path: path.join(REPO_ROOT, ".env") } }
    });
    assert.equal(envEdit.decision, "ask");

    const envExampleEdit = runHook("protect-secrets.js", {
      toolCall: { name: "edit_file", args: { Path: path.join(REPO_ROOT, ".env.example") } }
    });
    assert.equal(envExampleEdit.decision, "allow");

    const stateEdit = runHook("protect-secrets.js", {
      toolCall: { name: "write_file", args: { Path: path.join(REPO_ROOT, "data", "state.json") } }
    });
    assert.equal(stateEdit.decision, "ask");

    const forcePush = runHook("protect-secrets.js", {
      toolCall: { name: "run_command", args: { CommandLine: "git push --force origin main" } }
    });
    assert.equal(forcePush.decision, "deny");

    const safeCmd = runHook("protect-secrets.js", {
      toolCall: { name: "run_command", args: { CommandLine: "npm test" } }
    });
    assert.equal(safeCmd.decision, "allow");
  });

  it("syntax-guard hook returns empty object for valid JS and flags broken JS syntax", () => {
    const okRes = runHook("syntax-guard.js", {
      toolCall: { name: "edit_file", args: { Path: path.join(REPO_ROOT, "src", "core", "logger.js") } }
    });
    assert.deepEqual(okRes, {});

    const brokenPath = path.join(REPO_ROOT, "test", "temp-broken-hook-test.js");
    fs.writeFileSync(brokenPath, "const x = {;", "utf8");
    try {
      const badRes = runHook("syntax-guard.js", {
        toolCall: { name: "write_file", args: { Path: brokenPath } }
      });
      assert.match(badRes.overwriteResult || "", /Syntax check failed/);
    } finally {
      if (fs.existsSync(brokenPath)) fs.unlinkSync(brokenPath);
    }

    // Files outside watched directories are ignored
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dump-hook-outside-"));
    const outsideFile = path.join(tmpDir, "bad.js");
    fs.writeFileSync(outsideFile, "const = ;", "utf8");
    try {
      const ignoredRes = runHook("syntax-guard.js", {
        toolCall: { name: "write_file", args: { Path: outsideFile } }
      });
      assert.deepEqual(ignoredRes, {});
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
