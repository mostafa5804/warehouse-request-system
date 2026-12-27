import { spawn } from "node:child_process";
import path from "node:path";

const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
const srv = spawn(process.execPath, [nextBin, "start", "-p", "3099", "-H", "127.0.0.1"], {
  stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env },
});

srv.stdout.on("data", (d) => process.stdout.write(`[next] ${d}`));
srv.stderr.on("data", (d) => process.stderr.write(`[next-err] ${d}`));

async function waitForReady() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch("http://127.0.0.1:3099/login");
      if (res.status === 200) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

try {
  const ready = await waitForReady();
  if (!ready) {
    throw new Error("Next.js server did not become ready in time");
  }
  const tsxBin = path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
  const testProc = spawn(process.execPath, [tsxBin, "scripts/test-workflow.ts"], {
    stdio: "inherit",
    env: { ...process.env, TEST_BASE_URL: "http://127.0.0.1:3099" },
  });

  const code = await new Promise((resolve) => {
    testProc.on("exit", (c) => resolve(c ?? 1));
  });
  srv.kill("SIGTERM");
  process.exit(code);
} catch (err) {
  console.error(err);
  srv.kill("SIGTERM");
  process.exit(1);
}
