/** Reproduce the documented M3.5 loopback trials. Run on an idle development machine. */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const probe = fileURLToPath(new URL("./measure-room.js", import.meta.url));
// Rounded local regression limits derived from the cross-mode baseline in
// docs/pre-m4-architecture-review.md. Each run includes all clients and the server.
// Players, action p95 (ms), recovery (ms), state payload (MiB), peak RSS (MiB).
const limits = [
  [2, 25, 250, 0.25, 128],
  [8, 25, 250, 3.5, 144],
  [20, 25, 250, 20, 144],
  [32, 40, 500, 52, 192],
  [40, 50, 750, 82, 256],
  [60, 80, 1500, 200, 288],
];

function run(count, mode, timed = false) {
  const args = [probe, String(count), timed ? "1" : "20", String(count - 1), mode];
  if (timed) args.push("deadlines");
  const result = JSON.parse(execFileSync(process.execPath, args, { encoding: "utf8", timeout: 90000 }));
  console.log(JSON.stringify(result));
  return result;
}

function checkUsage(result, payloadMiB, rssMiB) {
  assert.ok(result.matchStateBytes > 0 && result.matchStateBytes <= payloadMiB * 1024 ** 2,
    `State traffic exceeds ${payloadMiB} MiB or was not measured`);
  assert.ok(result.processPeakRssKiB > 0 && result.processPeakRssKiB <= rssMiB * 1024,
    `Combined peak RSS exceeds ${rssMiB} MiB or was not measured`);
}

for (const [count, actionMs, recoveryMs, payloadMiB, rssMiB] of limits) {
  for (const mode of ["pairwise", "collective", "hybrid"]) {
    const result = run(count, mode);
    for (const key of ["submitAndEditP95Ms", "closeP95Ms", "advanceP95Ms"]) {
      assert.ok(Number.isFinite(result[key]) && result[key] <= actionMs, `${key} exceeds ${actionMs} ms`);
    }
    assert.ok(result.recoverMs <= recoveryMs, `Recovery exceeds ${recoveryMs} ms`);
    checkUsage(result, payloadMiB, rssMiB);
  }
}

const concurrent = run(60, "hybrid", true);
assert.equal(concurrent.rooms.length, 2);
assert.ok(Math.abs(concurrent.rooms[0].deadline - concurrent.rooms[1].deadline) <= 500,
  "Deadlines too far apart to exercise concurrent expiry");
for (const room of concurrent.rooms) {
  assert.ok(room.submitAndEditP95Ms <= 350, "Concurrent submissions exceeded 350 ms");
  assert.ok(room.deadlineLagMs >= 0 && room.deadlineLagMs <= 500, "Expiry outside 0–500 ms window");
  assert.ok(room.recoverMs <= 2500, "Concurrent recovery exceeded 2500 ms");
}
checkUsage(concurrent, 110, 320);
