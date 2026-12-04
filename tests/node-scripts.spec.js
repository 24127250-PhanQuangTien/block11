import { test, expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Runs the raw-WebSocket scripts inside `npm test`, so they share Playwright's webServer lifecycle.
function runScript(file) {
  const path = fileURLToPath(new URL(file, import.meta.url));
  return new Promise((resolve) => {
    execFile(process.execPath, [path], { timeout: 60_000 }, (error, stdout, stderr) => {
      resolve({ code: error ? (error.code ?? 1) : 0, output: `${stdout}${stderr}` });
    });
  });
}

for (const script of ['hostile.mjs', 'two-clients.mjs']) {
  test(`tests/${script} reports only PASS`, async () => {
    const { code, output } = await runScript(`./${script}`);
    console.log(output.trim());
    expect(output).not.toMatch(/^FAIL/m);
    expect(code).toBe(0);
  });
}
