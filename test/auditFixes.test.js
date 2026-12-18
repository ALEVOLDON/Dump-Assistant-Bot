const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { sanitizeExtension } = require("../src/services/mediaStorage");
const { markdownToHtml } = require("../src/services/rich");
const { readState, scheduleStateWrite, flushStateWrite } = require("../src/core/state");
const { writeQueue, readQueue, getQueuedPost, enqueuePost, removeQueuedPost } = require("../src/services/queue");

describe("Audit Fixes Regression Tests", () => {
  it("blocks dangerous extensions in mediaStorage.sanitizeExtension", () => {
    assert.equal(sanitizeExtension("evil.html", "document"), ".bin");
    assert.equal(sanitizeExtension("xss.svg", "photo"), ".jpg");
    assert.equal(sanitizeExtension("payload.js", "document"), ".bin");
    assert.equal(sanitizeExtension("shell.php", "document"), ".bin");
    assert.equal(sanitizeExtension("cover.webp", "photo"), ".webp");
    assert.equal(sanitizeExtension("clip.mp4", "video"), ".mp4");
    assert.equal(sanitizeExtension("doc.pdf", "document"), ".pdf");
  });

  it("keeps HTML entities escaped inside <tg-math*> tags", () => {
    const html = markdownToHtml("$$a < b && c > d$$", true);
    assert.match(html, /<tg-math-block>.*&lt;.*&amp;&amp;.*&gt;.*<\/tg-math-block>/);
  });

  it("respects defaults.autoReplyEnabled and backs up corrupted state.json", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dump-audit-state-"));
    try {
      const statePath = path.join(tmpDir, "state.json");
      const fresh = readState(statePath, { autoReplyEnabled: false });
      assert.equal(fresh.autoReplyEnabled, false);

      fs.writeFileSync(statePath, "{not valid json", "utf8");
      const recovered = readState(statePath, { autoReplyEnabled: true });
      assert.equal(recovered.autoReplyEnabled, true);
      const files = fs.readdirSync(tmpDir);
      assert.ok(files.some((f) => f.startsWith("state.json.corrupt.")));

      scheduleStateWrite(statePath, { ...recovered, autoReplyEnabled: false }, 5000);
      flushStateWrite();
      assert.equal(readState(statePath).autoReplyEnabled, false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("supports getQueuedPost and atomic queue writes without losing items", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dump-audit-queue-"));
    try {
      const queuePath = path.join(tmpDir, "queue.json");
      const entry = enqueuePost(queuePath, { postText: "Hello queue" }, {});
      assert.equal(getQueuedPost(queuePath, entry.id)?.postText, "Hello queue");
      writeQueue(queuePath, readQueue(queuePath));
      assert.equal(removeQueuedPost(queuePath, entry.id)?.id, entry.id);
      assert.equal(getQueuedPost(queuePath, entry.id), null);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
