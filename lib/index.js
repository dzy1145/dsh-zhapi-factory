// src/index.mjs
import { readFile as readFile2 } from "node:fs/promises";
import { join as join3 } from "node:path";

// src/paths.mjs
import { access, mkdir, realpath, readFile, lstat, rename, writeFile, readdir, statfs } from "node:fs/promises";
import { dirname, join, basename, resolve, isAbsolute, parse, delimiter } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
var run = promisify(execFile);
var unzip = promisify(gunzip);
var lib = dirname(fileURLToPath(import.meta.url));
var home = () => join(process.env.DSH_HOME || join(homedir(), ".dsh"), "zhapi-factory");
var sha = (b) => createHash("sha256").update(b).digest("hex");
async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}
async function safeDir(dir) {
  if (!await exists(dir)) {
    const parent = dirname(dir);
    if (parent === dir) throw Error("工作目录不可用");
    await safeDir(parent);
    try {
      await mkdir(dir);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
  const info = await lstat(dir);
  if (!info.isDirectory() || info.isSymbolicLink() || resolve(await realpath(dir)).toLowerCase() !== resolve(dir).toLowerCase())
    throw Error("请选择本地实体文件夹");
  return dir;
}
async function atomic(file, bytes) {
  const tmp = file + ".new-" + randomUUID();
  if (!bytes.length) throw Error("文件为空");
  await writeFile(tmp, bytes, { flag: "wx" });
  if (sha(await readFile(tmp)) !== sha(bytes)) throw Error("写入校验失败");
  await rename(tmp, file);
}
async function workspace(directory) {
  if (typeof directory !== "string" || !isAbsolute(directory) || /^[/\\]{2}/.test(directory) || /[<>"|?*\x00-\x1f:]/.test(directory.slice(2)) || directory.length > 170)
    throw Error("请选择路径较短的本地目录");
  const source = resolve(directory);
  if (!await exists(source)) throw Error("目录不存在");
  await safeDir(source);
  const mark = "zhapi.workspace.json";
  const root = await safeDir(basename(source) === "扎啤工厂" || await exists(join(source, mark)) ? source : join(source, "扎啤工厂"));
  const marker = join(root, mark);
  if (await exists(marker)) {
    const info = await lstat(marker);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 4096) throw Error("工作区标记无效");
    const old = JSON.parse(await readFile(marker, "utf8"));
    if (old.app !== "dsh-zhapi-factory" || old.format !== 1) throw Error("该目录不是兼容的工厂工作区");
  } else {
    if ((await readdir(root)).length) throw Error("该目录已包含其他文件，请另选空目录");
    await writeFile(marker, JSON.stringify({ app: "dsh-zhapi-factory", format: 1 }) + "\n", { flag: "wx" });
  }
  for (const name2 of [".factory", "待发布", "已发布", "制作", "会话"]) await safeDir(join(root, name2));
  return root;
}
async function deployRuntime(root, bundle = lib) {
  const packed = await readFile(join(bundle, "manifest.json"));
  const manifest = JSON.parse(packed);
  const archive = await readFile(join(bundle, "runtime.tar.gz"));
  if (sha(archive) !== manifest.sha256) throw Error("插件资源校验失败，请重新安装");
  const data = await unzip(archive, { maxOutputLength: 48 * 1024 * 1024 });
  const parent = await safeDir(join(root, ".factory", "runtime"));
  const dir = await safeDir(join(parent, sha(packed).slice(0, 16)));
  for (const [file, { offset, size, hash: digest }] of Object.entries(manifest.files)) {
    if (file.split("/").some((x) => !x || x === "." || x === ".." || /[\\:]/.test(x)) || !Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset < 512 || size < 1 || offset + size > data.length)
      throw Error("安装清单无效");
    const dest = join(dir, file);
    let folder = dir;
    for (const part of file.split("/").slice(0, -1)) folder = await safeDir(join(folder, part));
    if (await exists(dest)) {
      const info = await lstat(dest);
      if (!info.isFile() || info.isSymbolicLink()) throw Error("运行目录存在链接");
      if (sha(await readFile(dest)) === digest) continue;
    }
    const bytes = data.subarray(offset, offset + size);
    if (sha(bytes) !== digest) throw Error("安装包校验失败，请重新安装插件");
    await atomic(dest, bytes);
  }
  await atomic(join(parent, "active.json"), packed);
  return dir;
}
function childEnv() {
  const safe = /^(SystemRoot|ComSpec|windir|TEMP|TMP|HOME|PATHEXT|USERPROFILE|LOCALAPPDATA|APPDATA|ProgramData|ProgramFiles(?:\(x86\))?|ProgramW6432|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE|PATH|LANG|LC_ALL|HOMEDRIVE|HOMEPATH|USERNAME|PUBLIC|ALLUSERSPROFILE)$/i;
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => safe.test(k)));
}
var checkExe = async (path, args, verify) => {
  if (!isAbsolute(path) || !await exists(path)) return false;
  try {
    const { stdout } = await run(path, args, { cwd: dirname(path), windowsHide: true, timeout: 12e3, env: childEnv() });
    return verify.test(stdout);
  } catch {
    return false;
  }
};
async function find(names, args, check) {
  for (const path of names) if (await checkExe(path, args, check)) return path;
  return null;
}
var builds = {
  ffmpeg: { archive: "9a037451895b21fbfe839d7c95ec2cb314d57ad2a682126b160f1feb1cbf432f", binary: "3256173f3f8bffd7df12227c68adf68025edb1832273a9530688a7bb1ed8edec", size: 105423872 },
  ffprobe: { archive: "7934af08d4f063a11c53fa09242c66b84437afd9dbd79b75546428a2173ca21d", binary: "f0d36ecbbdd3bcfac3efa078c96c7271c2e68b3810595552ac3b7f17e9a65c52", size: 105221120 }
};
async function unpackTool(name2, packed) {
  const spec = builds[name2];
  if (sha(packed) !== spec.archive) throw Error("工具包 SHA-256 校验失败");
  const tar = await unzip(packed, { maxOutputLength: 11e7 });
  for (let i = 0; i + 512 <= tar.length; ) {
    const leaf = tar.toString("ascii", i, i + 100).split("\0")[0];
    const length = parseInt(tar.toString("ascii", i + 124, i + 136), 8);
    if (!Number.isFinite(length) || length < 0 || i + 512 + length > tar.length) break;
    if (leaf === "package/bin/" + name2 + ".exe") {
      const exe = tar.subarray(i + 512, i + 512 + length);
      if (length !== spec.size || sha(exe) !== spec.binary) break;
      return exe;
    }
    i += 512 + Math.ceil(length / 512) * 512;
  }
  throw Error("工具包内容不完整");
}
async function provision(root, name2, phase, signal) {
  const folder = await safeDir(join(root, ".factory", "tools"));
  const dest = join(folder, name2 + ".exe");
  if (await exists(dest) && !(await lstat(dest)).isSymbolicLink() && sha(await readFile(dest)) === builds[name2].binary) return dest;
  const pkg = name2 + "-win32-x64", rel = "/@seankit/" + pkg + "/-/" + pkg + "-9.0.2.tgz";
  for (const base2 of ["https://registry.npmmirror.com", "https://registry.npmjs.org"]) {
    try {
      phase("下载 " + name2);
      const res = await fetch(base2 + rel, { signal: AbortSignal.any([signal, AbortSignal.timeout(15e4)]) });
      if (!res.ok || !res.body) continue;
      const chunks = [];
      let total = 0;
      for await (const chunk of res.body) {
        total += chunk.length;
        if (total > 43e6) throw Error("下载内容过大");
        chunks.push(chunk);
        phase("下载 " + name2 + " · " + (total / 1048576).toFixed(1) + " MB");
      }
      phase("核验 " + name2);
      const binary = await unpackTool(name2, Buffer.concat(chunks));
      await atomic(dest, binary);
      return dest;
    } catch {
      signal.throwIfAborted();
    }
  }
  throw Error("未能安装 " + name2 + "，请检查网络或将 FFmpeg 加入 PATH 后重试");
}
async function tools(root, phase, signal) {
  if (process.platform !== "win32") throw Error("当前版本支持 Windows 10 / 11 桌面版 DSH");
  const roots = [process.resourcesPath, join(dirname(process.execPath), "resources"), ...[
    ...process.execArgv,
    ...process.argv
  ].filter((f) => /[\\/]app\.asar[\\/]/.test(f)).map((f) => f.split(/[\\/]app\.asar[\\/]/)[0])];
  const deps = [...new Set(roots.filter(Boolean).map((r) => join(r, "runtime", "primary-runtime", "dependencies")))];
  const path = (process.env.PATH || "").split(delimiter).map((p) => p.replace(/^"|"$/g, "")).filter((p) => isAbsolute(p) && p !== parse(p).root);
  const fromPath = (name2) => path.map((p) => join(p, name2 + ".exe")).filter((f) => !/\\Microsoft\\WindowsApps\\/i.test(f));
  const space = await statfs(root);
  if (space.bavail * space.bsize < 512 * 1024 * 1024) throw Error("工作目录剩余空间不足 512 MB");
  phase("检查运行环境");
  const python = await find(
    [...deps.map((p) => join(p, "python", "python.exe")), ...fromPath("python")],
    ["-I", "-c", "import sys,sqlite3;print(int(sys.version_info >= (3,11)))"],
    /^1/
  );
  const node = await find(
    [...deps.map((p) => join(p, "node", "bin", "node.exe")), ...fromPath("node")],
    ["--version"],
    /^v(?:2[2-9]|[3-9]\d)\./
  );
  if (!python || !node) throw Error("未找到 DSH 内置 Python 3.11+ 或 Node 22+，请修复桌面端运行环境");
  const edge = ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"].map((k) => process.env[k]).filter(Boolean).map((p) => join(p, "Microsoft", "Edge", "Application", "msedge.exe"));
  if (!(await Promise.all(edge.map(exists))).some(Boolean)) throw Error("请在本机安装 Microsoft Edge");
  const result = { python, node };
  for (const key of ["ffmpeg", "ffprobe"]) {
    const check = new RegExp("^" + key + " version (?:[6-9]|[1-9]\\d+)\\.");
    result[key] = await find(fromPath(key), ["-version"], check) || await provision(root, key, phase, signal);
  }
  return result;
}

// src/worker.mjs
import { createInterface } from "node:readline";
import { spawn } from "node:child_process";
import { request } from "node:http";
import { randomBytes } from "node:crypto";
import { join as join2 } from "node:path";

// src/model.mjs
async function catalog(llm) {
  const routes = [];
  for (const p of await llm.listProviders()) {
    try {
      for (const m of await llm.listModels(p.id)) {
        if (!m.id || m.inputModalities && !m.inputModalities.includes("text")) continue;
        const key = p.id + " / " + m.id;
        if (!routes.some((x) => x.key === key)) routes.push({ key, provider: p.id, model: m.id });
      }
    } catch {
    }
  }
  return routes;
}
function resolveModel(routes, key) {
  if (key === "自动") {
    const pick = routes.find((x) => /deepseek/i.test(x.provider) && /flash/i.test(x.model)) ?? routes.find((x) => /deepseek/i.test(x.provider)) ?? routes[0];
    if (pick) return pick;
  } else {
    const pick = routes.find((x) => x.key === key);
    if (pick) return pick;
  }
  throw Error("DSH 中没有可用的所选模型，请检查账号与模型设置");
}
async function answer(llm, request2, signal) {
  const { provider, model } = resolveModel(await catalog(llm), request2.model);
  const { prompt } = request2;
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 1e5) throw Error("模型输入长度异常");
  let text = "", finish;
  const messages = [{ role: "user", content: [{ type: "text", text: prompt }] }];
  const input = { provider, model, messages, signal };
  for await (const chunk of llm.stream(input)) {
    signal.throwIfAborted();
    if (chunk.type === "text-delta") text += chunk.text;
    if (chunk.type === "finish") finish = chunk.reason.kind;
    if (text.length > 2e5) throw Error("模型回复过长，请减小批量");
  }
  signal.throwIfAborted();
  if (finish === "max-tokens") throw Error("回复已达到模型长度限制，请减小批量");
  if (finish !== "stop" || !text.trim()) throw Error("DSH 模型未完成回复，请在模型设置中核对账号和额度");
  return text.trim();
}

// src/worker.mjs
async function launch({ dir, root, runtime, llm, signal, onExit }) {
  const pass = randomBytes(32).toString("hex");
  const child = spawn(runtime.python, ["-I", "-B", "-u", "-X", "utf8", join2(dir, "worker.py")], {
    cwd: dir,
    windowsHide: true,
    env: { ...childEnv(), PYTHONUTF8: "1" },
    stdio: ["pipe", "pipe", "pipe"]
  });
  const life = new AbortController();
  const pending = /* @__PURE__ */ new Map();
  const send2 = (msg) => {
    if (child.stdin.writable) child.stdin.write(JSON.stringify(msg) + "\n");
  };
  let addr = null, stop = false;
  const finish = () => {
    if (stop) return;
    stop = true;
    life.abort();
    child.stdin.end();
    const timer = setTimeout(() => {
      if (child.exitCode == null) child.kill();
    }, 8e3);
    timer.unref();
  };
  signal.addEventListener("abort", finish, { once: true });
  child.on("exit", () => {
    life.abort();
    signal.removeEventListener("abort", finish);
    if (!stop && addr) onExit();
  });
  child.stdin.on("error", () => {
  });
  child.stderr.resume();
  const stream = createInterface({ input: child.stdout });
  const ready = new Promise((resolve2, reject) => {
    const fail = () => reject(Error("工厂进程无法启动，请检查工作目录与运行环境"));
    child.once("error", fail);
    child.once("exit", fail);
    const timeout = setTimeout(fail, 4e4);
    timeout.unref();
    stream.on("line", async (line) => {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }
      const { kind, ticket } = message;
      if (kind === "ready" && Number.isInteger(message.port) && message.port > 0 && message.port <= 65535) {
        clearTimeout(timeout);
        addr = "http://127.0.0.1:" + message.port;
        return resolve2();
      }
      if (kind === "error") return reject(Error(String(message.error).slice(0, 250)));
      if (kind === "cancel") return pending.get(ticket)?.abort();
      if (kind !== "model" || !ticket || pending.has(ticket)) return;
      const ctl = new AbortController();
      pending.set(ticket, ctl);
      try {
        const text = await answer(llm, message, AbortSignal.any([life.signal, ctl.signal, AbortSignal.timeout(48e4)]));
        send2({ ticket, text });
      } catch (e) {
        const error = /^(DSH |回复已达到|模型输入|模型回复)/.test(e.message) ? e.message : "DSH 模型调用中断，请检查模型设置并重试";
        send2({ ticket, error });
      } finally {
        pending.delete(ticket);
      }
    });
  });
  let epoch = 0;
  async function refresh() {
    const current = ++epoch;
    try {
      const routes = await catalog(llm);
      if (!stop && current === epoch) {
        const pick = routes.length ? resolveModel(routes, "自动").key : "";
        send2({ kind: "models", models: routes.map((x) => x.key), pick });
      }
    } catch {
    }
  }
  try {
    signal.throwIfAborted();
    send2({ pass, root, runtime });
    void refresh();
    await ready;
  } catch (e) {
    finish();
    throw e;
  }
  return {
    root,
    finish,
    refresh,
    async canSwitch() {
      const r = await fetch(addr + "/internal/idle", { headers: { "X-Zhapi-Host": pass }, signal: AbortSignal.timeout(4e3) });
      if (!r.ok) return false;
      return (await r.json()).idle;
    },
    proxy(req, res, path, body2) {
      const { headers } = req;
      const safe = { "X-Zhapi-Host": pass };
      for (const field of ["range", "x-factory", "content-type"]) if (typeof headers[field] === "string") safe[field] = headers[field];
      if (body2) safe["Content-Length"] = body2.length;
      const upstream = request(addr + path, { method: req.method, headers: safe }, (reply) => {
        for (const [name2, value] of Object.entries(reply.headers)) {
          if (value !== void 0 && !["connection", "transfer-encoding", "keep-alive", "set-cookie", "server"].includes(name2))
            res.setHeader(name2, value);
        }
        res.statusCode = reply.statusCode;
        reply.on("error", () => res.destroy());
        reply.pipe(res);
      });
      upstream.on("error", () => {
        if (!res.headersSent) {
          res.writeHead(503, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "工厂已离线，请重新打开" }));
        } else res.destroy();
      });
      res.on("close", () => upstream.destroy());
      upstream.end(body2);
    }
  };
}

// src/index.mjs
var name = "zhapi-factory";
var inject = ["webServer", "llm"];
var base = "/api/zhapi-factory";
function send(res, status, obj) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin"
  });
  res.end(JSON.stringify(obj));
}
function local(req) {
  const addr = req.socket?.remoteAddress?.replace(/^::ffff:/, "");
  if (!["127.0.0.1", "::1"].includes(addr)) return false;
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || "")) return false;
  if (req.headers.origin && !["http://" + req.headers.host, "https://" + req.headers.host].includes(req.headers.origin)) return false;
  return ["none", "same-origin", void 0].includes(req.headers["sec-fetch-site"]);
}
async function body(req) {
  if (!req.headers["content-type"]?.startsWith("application/json")) throw Error("需要 JSON 请求");
  let count = 0;
  const parts = [];
  for await (const part of req) {
    count += part.length;
    if (count > 192 * 1024) throw Error("请求过长");
    parts.push(part);
  }
  return Buffer.concat(parts);
}
function apply(ctx) {
  let updateModels = () => {
  };
  ctx.on("llm/models-updated", () => updateModels());
  ctx.on("llm/adapters-updated", () => updateModels());
  ctx.effect(() => {
    const options = join3(home(), "workspace.json");
    const life = new AbortController();
    let loaded = null, loading = true, phase = "正在恢复工作区", failure = "", root = "";
    updateModels = () => {
      void loaded?.refresh();
    };
    const status = () => ({ root, loading, phase, ready: !!loaded && !loading, failure });
    const start = async (target) => {
      loading = true;
      failure = "";
      try {
        if (loaded && !await loaded.canSwitch()) throw Error("还有在途任务，请先完成或取消本机计划");
        phase = "检查工作目录";
        const next = await workspace(target);
        if (next.toLowerCase() === loaded?.root.toLowerCase()) return;
        const runtime = await tools(next, (msg) => {
          phase = msg;
        }, life.signal);
        phase = "部署制作组件";
        const dir = await deployRuntime(next);
        life.signal.throwIfAborted();
        phase = "连接 DSH 模型";
        let worker;
        worker = await launch({ dir, root: next, runtime, llm: ctx.llm, signal: life.signal, onExit: () => {
          if (loaded === worker) {
            loaded = null;
            failure = "工作进程已停止";
          }
        } });
        try {
          await safeDir(home());
          await atomic(options, JSON.stringify({ root: next }, null, 2) + "\n");
        } catch (e) {
          worker.finish();
          throw e;
        }
        loaded?.finish();
        loaded = worker;
        root = next;
      } catch (e) {
        failure = e.code ? "部署失败 · " + e.code : String(e.message || "启动失败").slice(0, 260);
      } finally {
        loading = false;
        phase = "";
      }
    };
    void (async () => {
      try {
        if (!await exists(options)) {
          loading = false;
          return;
        }
        root = JSON.parse(await readFile2(options, "utf8")).root;
        if (!root || !await exists(join3(root, "zhapi.workspace.json"))) throw Error("原工作区不可用，请重新选择目录");
        await start(root);
      } catch (e) {
        loading = false;
        failure = "原工作区不可用，请重新选择目录";
      }
    })();
    const dispose = ctx.webServer.register({ kind: "prefix", path: base, auth: "required", handler: async (req, res) => {
      try {
        if (!local(req)) return send(res, 403, { error: "请从 DSH 本机窗口打开" });
        const url = new URL(req.url, "http://localhost");
        const path = url.pathname.slice(base.length);
        if (req.headers["x-zhapi-panel"] === "1") {
          if (path === "/status" && req.method === "GET") return send(res, 200, status());
          if (path === "/deploy" && req.method === "POST") {
            const data = JSON.parse((await body(req)).toString());
            if (loading) return send(res, 409, { error: "正在恢复工作区" });
            void start(data.directory);
            return send(res, 202, status());
          }
        }
        if (path.startsWith("/desk/") && ["POST", "GET", "HEAD"].includes(req.method)) {
          if (!loaded || loading) return send(res, 503, { error: "工厂正在启动，请重新打开" });
          const tail = path.slice(5);
          if (!/^\/(?:|app\.(?:css|js)|icon\.svg|api\/(?:state|meta|render|action|folder)|(?:movie|poster)\/[a-zA-Z0-9_-]+)$/.test(tail))
            return send(res, 404, { error: "路径不存在" });
          return loaded.proxy(req, res, tail + url.search, req.method === "POST" ? await body(req) : null);
        }
        send(res, 404, { error: "路径不存在" });
      } catch {
        if (!res.headersSent) send(res, 400, { error: "本机请求无效" });
      }
    } });
    return () => {
      updateModels = () => {
      };
      dispose();
      life.abort();
      loaded?.finish();
    };
  }, "zhapi: 本机工作区");
}
export {
  apply,
  inject,
  local,
  name
};
