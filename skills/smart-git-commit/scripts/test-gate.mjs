import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

const fileContains = (path, pattern) =>
  existsSync(path) && pattern.test(readFileSync(path, "utf8"));

function detect() {
  if (existsSync("package.json")) {
    let pkg;
    try {
      pkg = JSON.parse(readFileSync("package.json", "utf8"));
    } catch {
      throw new Error("Cannot read package.json as JSON.");
    }
    if (!pkg || Array.isArray(pkg) || typeof pkg !== "object") {
      throw new Error("package.json must contain an object.");
    }
    if (typeof pkg.scripts?.test === "string" && pkg.scripts.test.trim()) {
      const manager = pkg.packageManager ?? "npm";
      const name = typeof manager === "string" ? manager.split("@", 1)[0] : null;
      if (!["npm", "pnpm", "yarn", "bun"].includes(name)) {
        throw new Error("Unsupported packageManager; use the project's documented test command.");
      }
      return [name, ...(name === "bun" ? ["run", "test"] : ["test"])];
    }
  }
  if (existsSync("pytest.ini") || fileContains("pyproject.toml", /^\s*\[tool\.pytest(?:\.[\w.-]+)?\]/m)) {
    return ["python", "-m", "pytest", "--tb=short", "-q"];
  }
  if (existsSync("Cargo.toml")) return ["cargo", "test"];
  if (existsSync("go.mod")) return ["go", "test", "./..."];
  if (["GNUmakefile", "makefile", "Makefile"].some((path) => fileContains(path, /^test\s*:/m))) {
    return ["make", "test"];
  }
  if (existsSync(".rspec")) return ["bundle", "exec", "rspec"];
  if (existsSync("mix.exs")) return ["mix", "test"];
  if (existsSync("gradlew") && (existsSync("build.gradle") || existsSync("build.gradle.kts"))) {
    return ["bash", "./gradlew", "test"];
  }
  if (existsSync("CTestTestfile.cmake")) return ["ctest", "--output-on-failure"];
  return null;
}

function run(command, timeout) {
  const start = performance.now();
  const grouped = process.platform !== "win32";
  const child = spawn(command[0], command.slice(1), {
    shell: false, detached: grouped, stdio: "ignore",
  });
  return new Promise((resolve) => {
    let interrupted = null;
    const stop = (reason) => {
      if (interrupted) return;
      interrupted = reason;
      if (child.pid === undefined) return;
      try {
        if (grouped) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch (error) {
        if (error.code !== "ESRCH") child.kill("SIGKILL");
      }
    };
    const timeoutId = setTimeout(() => stop("timeout"), timeout);
    const interrupt = () => stop("interrupted");
    process.once("SIGINT", interrupt);
    process.once("SIGTERM", interrupt);
    let launchError = null;
    child.once("error", (error) => {
      launchError = error.code === "ENOENT" ? "runner_not_installed" : "runner_error";
    });
    child.once("close", (code, signal) => {
      clearTimeout(timeoutId);
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", interrupt);
      const reason = interrupted ?? launchError ?? (signal ? "signaled" : code === 0 ? null : "test_failed");
      if (reason) process.exitCode = 1;
      resolve({
        status: reason ? "fail" : "pass", command, exit_code: code, reason,
        elapsed_ms: Math.round(performance.now() - start),
      });
    });
  });
}

try {
  let detectOnly = false;
  let timeout = 300_000;
  const args = process.argv.slice(2);
  if (args[0] === "--detect-only") {
    args.shift();
    detectOnly = true;
  }
  if (args.length) {
    if (detectOnly || args.length !== 2 || args[0] !== "--timeout-ms" ||
        !/^\d+$/.test(args[1]) || Number(args[1]) < 1 || Number(args[1]) > 1_800_000) {
      throw new Error("Usage: detect-test-runner.sh [--detect-only | --timeout-ms 1..1800000]");
    }
    timeout = Number(args[1]);
  }
  const command = detect();
  const result = !command ? { status: "not_found", command: null }
    : detectOnly ? { status: "detected", command }
    : await run(command, timeout);
  console.log(JSON.stringify(result));
} catch (error) {
  console.log(JSON.stringify({ status: "error", message: error.message }));
  process.exitCode = 1;
}
