import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";

// Close stdin for a clean server shutdown on Windows as well as Unix.
export default async function setup() {
  const python =
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python";
  const server = spawn(join("backend", ".venv", python), ["tests/serve.py"], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "inherit"],
  });
  const exit = once(server, "exit");
  const [message] = await Promise.race([once(server.stdout, "data"), exit]);
  if (message?.toString().trim() !== "ready") {
    server.stdin.end();
    throw new Error("测试服务器启动失败");
  }
  return async () => {
    server.stdin.end();
    await exit;
  };
}
