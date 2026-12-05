import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));

for (const override of [false, true]) {
  test(`npm start settings load .env${override ? " while exported variables take precedence" : " including room capacity"}`, async (t) => {
    const directory = await mkdtemp(path.join(tmpdir(), "pd-env-test-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    await symlink(path.join(root, "server"), path.join(directory, "server"), "dir");
    await writeFile(path.join(directory, ".env"), "PORT=0\nNODE_ENV=test\nMAX_ROOM_PLAYERS=7\n");
    const { scripts } = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
    const environment = { ...process.env };
    for (const name of ["PORT", "NODE_ENV", "MAX_ROOM_PLAYERS"]) delete environment[name];
    if (override) environment.MAX_ROOM_PLAYERS = "9";
    // Use the actual npm start arguments without a shell or an npm wrapper process.
    const child = spawn(process.execPath, scripts.start.split(" ").slice(1), {
      cwd: directory, env: environment, stdio: ["ignore", "pipe", "pipe"],
    });
    t.after(async () => {
      if (child.exitCode === null) {
        const exited = once(child, "exit");
        child.kill();
        await exited;
      }
    });
    const record = await new Promise((resolve, reject) => {
      let output = "";
      const timer = setTimeout(() => reject(new Error(`Startup timed out: ${output}`)), 5_000);
      child.on("error", (error) => { clearTimeout(timer); reject(error); });
      child.on("exit", (code) => { clearTimeout(timer); reject(new Error(`Early exit ${code}: ${output}`)); });
      child.stdout.on("data", (chunk) => {
        output += chunk;
        const line = output.split("\n").find((entry) => entry.includes('"event":"server.listening"'));
        if (line) { clearTimeout(timer); resolve(JSON.parse(line)); }
      });
      child.stderr.on("data", (chunk) => { output += chunk; });
    });
    assert.equal(record.environment, "test");
    assert.equal(record.maxRoomPlayers, override ? 9 : 7);
  });
}
