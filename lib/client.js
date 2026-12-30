window.__ModuleLoader__.load({id:"dsh-zhapi-factory",factory:(require)=>{const module={exports:{}};const exports=module.exports;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client.jsx
var client_exports = {};
__export(client_exports, {
  apply: () => apply,
  inject: () => inject,
  name: () => name
});
module.exports = __toCommonJS(client_exports);
var import_react = require("react");
var import_jsx_runtime = require("react/jsx-runtime");
var name = "zhapi-factory-panel";
var inject = ["slots", "layout", "uiWorkspace"];
var id = "zhapi-factory";
var base = "/api/zhapi-factory";
function Icon({ size = 18 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.7",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M3 20V10l6-3v4l6-4v4l1.7-1 1-7h2l1.3 17H3Z" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "m9 14 2 1.7-2 1.7m5-3.4-2 1.7 2 1.7M5 3v4M3 5h4" })
      ]
    }
  );
}
async function query(path, value) {
  const r = await fetch(base + path, {
    method: value ? "POST" : "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "X-Zhapi-Panel": "1", "Content-Type": "application/json" },
    body: value ? JSON.stringify(value) : void 0
  });
  const body = await r.json().catch(() => ({ error: "无法连接 DSH 本机服务" }));
  if (!r.ok || body.error) throw Error(body.error || "无法连接工厂");
  return body;
}
var button = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  borderRadius: 11,
  border: "none",
  background: "#17624f",
  color: "white",
  cursor: "pointer",
  padding: "0 20px",
  minHeight: 42,
  fontSize: 14,
  fontWeight: 560
};
function Panel({ pick }) {
  const [state, update] = (0, import_react.useState)(null), [busy, setBusy] = (0, import_react.useState)(false), [error, warn] = (0, import_react.useState)("");
  const [custom, edit] = (0, import_react.useState)(false), [path, setPath] = (0, import_react.useState)("");
  const [switching, switchTo] = (0, import_react.useState)(false);
  (0, import_react.useEffect)(() => {
    let alive = true;
    query("/status").then((x) => {
      if (alive) {
        update(x);
        if (x.ready && x.failure) switchTo(true);
      }
    }).catch((e) => {
      if (alive) warn(e.message);
    });
    function message(e) {
      if (e.origin === location.origin && e.data?.kind === "zhapi:workspace" && e.source === document.querySelector("iframe[data-zhapi-frame]")?.contentWindow) switchTo(true);
    }
    window.addEventListener("message", message);
    return () => {
      alive = false;
      window.removeEventListener("message", message);
    };
  }, []);
  (0, import_react.useEffect)(() => {
    if (!state?.loading) return;
    let active = true;
    const job = setTimeout(() => query("/status").then((v) => {
      if (active) {
        update(v);
        if (v.ready && v.failure) switchTo(true);
      }
    }).catch((e) => {
      if (active) warn(e.message);
    }), 650);
    return () => {
      active = false;
      clearTimeout(job);
    };
  }, [state]);
  async function choose(value) {
    warn("");
    setBusy(true);
    try {
      const target = value ?? await pick();
      if (target === null) return;
      if (typeof target !== "string" || !target.trim()) throw Error("请选择本机文件夹");
      const next = await query("/deploy", { directory: target.trim() });
      update(next);
      switchTo(!!(next.ready && next.failure));
    } catch (e) {
      warn(e.message);
      edit(true);
    } finally {
      setBusy(false);
    }
  }
  if (state?.ready && !switching) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "iframe",
    {
      title: "扎啤工厂",
      "data-zhapi-frame": "",
      src: base + "/desk/",
      allow: "fullscreen",
      style: { height: "100%", width: "100%", border: 0, display: "block", background: "#f7f8f6" }
    }
  );
  const working = (busy || !state && !error || state?.loading) && !error;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { "data-zhapi-setup": "", style: {
    fontFamily: 'system-ui,"Microsoft YaHei",sans-serif',
    height: "100%",
    boxSizing: "border-box",
    display: "grid",
    placeItems: "center",
    background: "radial-gradient(ellipse at 48% 78%,#e7eee7,transparent 64%),#f7f8f6",
    color: "#1d2c27",
    padding: "28px 16px",
    overflow: "auto"
  }, children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { style: { display: "grid", justifyItems: "center", textAlign: "center", gap: 18, maxWidth: 440, width: "100%" }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: {
      background: "#17624f",
      color: "#fffbdc",
      width: 60,
      height: 60,
      borderRadius: 18,
      display: "grid",
      placeItems: "center",
      boxShadow: "0 12px 24px #20544721"
    }, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, { size: 37 }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", { style: { fontSize: 26, letterSpacing: 1, fontWeight: 640, margin: 0 }, children: "扎啤工厂" }),
    working ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { role: "status", style: { fontSize: 14, color: "#53665e" }, children: state?.phase || "正在连接工作区" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { fontSize: 14, color: "#62736b", overflowWrap: "anywhere" }, children: state?.root || "选择工作目录，自动部署到「扎啤工厂」" }),
      (error || state?.failure) && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { role: "alert", style: { fontSize: 13, color: "#994337", overflowWrap: "anywhere" }, children: error || state.failure }),
      custom && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        "input",
        {
          autoFocus: true,
          "aria-label": "目录路径",
          value: path,
          onChange: (e) => setPath(e.target.value),
          placeholder: "本机目录",
          style: { width: "100%", border: "1px solid #c9d9ce", background: "#fff", color: "#1b372d", padding: 12, borderRadius: 10 }
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: "center" }, children: [
        switching && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: { ...button, background: "white", color: "#375346" }, onClick: () => {
          warn("");
          switchTo(false);
        }, children: "返回工厂" }),
        state?.root && !switching && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: { ...button, background: "white", color: "#375346" }, onClick: () => choose(state.root), children: "重试" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: button, onClick: () => choose(custom ? path : void 0), children: custom ? "部署到此目录" : switching ? "切换目录" : "选择目录" })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: { cursor: "pointer", fontSize: 13, color: "#66796f", border: 0, background: "none" }, onClick: () => edit(!custom), children: custom ? "使用目录选择器" : "输入路径" })
    ] })
  ] }) });
}
function apply(ctx) {
  const pick = () => globalThis.__DSH_DIRECTORY_PICKER__?.pick?.() ?? ctx.uiWorkspace.pickDirectory();
  ctx.effect(() => {
    const dispose = [
      ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
        name: "sidebar.panellist",
        id,
        order: 25,
        label: () => "扎啤工厂"
      }, Icon)),
      ctx.slots.inject("main", () => ctx.slots.register({ name: "main", key: id, inject: () => ({ pick }) }, Panel))
    ];
    return () => dispose.reverse().forEach((fn) => fn());
  }, "zhapi: 注册扎啤工厂");
}
return module.exports;}});
