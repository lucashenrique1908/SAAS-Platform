// Local UI check with a synthetic API. No browser profile or database reuse.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const desktop = process.argv.includes("--subscription-desktop");
const availability = process.argv.includes("--availability");
const blocks = availability || process.argv.includes("--blocks");
const output = path.resolve(
  blocks
    ? "artifacts/sprint-15-blocos-" + Date.now()
    : desktop
      ? "artifacts/sprint-15-assinatura-desktop"
      : "artifacts/sprint-15-validacao-visual",
);
const routes = {
  "/auth/me": {
    email: "demo@example.test",
    memberships: [
      {
        organizationSlug: "sample",
        organizationName: "Studio",
        isActive: true,
        role: "owner",
        organizationId: "fixture",
        permissions: [],
      },
    ],
  },
  "/organizations/sample/connect": { linked: false },
  "/organizations/sample/active": {},
  "/organizations/sample/contacts?page=1&search=": [],
  "/organizations/sample": {
    role: "owner",
    capabilities: [],
    permissions: [],
    modules: [],
    activity: [],
    organization: {
      name: "Studio",
      slug: "sample",
      isActive: true,
      country: "PT",
    },
  },
  "/organizations/sample/developer/integrations": [],
  "/commerce/me": {
    label: "Free",
    usage: { workspaces: 1, resumes: 0 },
    limits: { workspaces: 2, resumes: 1 },
    capabilities: {},
  },
  "/commerce/billing": { configured: false, account: null },
  "/commerce/me/billing-history": [],
  "/commerce/support": [],
  "/commerce/support/usage": {
    requests: "0",
    input_tokens: null,
    output_tokens: null,
  },
  "/commerce/support/contexts": {
    sources: [
      {
        org: "sample",
        id: "example",
        workspace: "Studio",
        purpose: "learning",
        title: "Fundamentos de TypeScript",
      },
    ],
    history: [],
  },
  "/maintenance/overview": {
    observed: new Date().toISOString(),
    micros: "0",
    unresolved: 0,
    budget: null,
    providers: [],
    availability: availability
      ? ["operational", "unavailable", "unknown", "unconfigured"].map(
          (state, i) => ({
            provider: "Fornecedor de teste " + (i + 1),
            state,
            checked: i === 3 ? null : new Date().toISOString(),
          }),
        )
      : [],
    checks: [],
  },
  "/commerce/support/incidents": [],
  "/commerce/support/metrics": {
    open: "1",
    pending: "0",
    resolved: "0",
    overdue: "0",
    mail_failures: "0",
    database_status: "OK",
    challenges: "0",
    channel_errors: "0",
    simulated_disputes: "0",
    queued: "0",
    requests: "0",
    test_renewals: "0",
    failures: "0",
  },
  "/commerce/support/queue": [
    {
      id: "synthetic",
      subject: "Consulta de faturas",
      category: "billing",
      status: "open",
      description: "Onde encontro o histórico da assinatura?",
      opened_at: new Date().toISOString(),
      due_at: new Date(Date.now() + 86400000).toISOString(),
    },
  ],
  "/commerce/plans": [
    {
      code: "free",
      label: "Free",
      monthlyCents: null,
      annualCents: null,
      limits: { workspaces: 1, members: 1, resumes: 1 },
      capabilities: {},
    },
    {
      code: "premium",
      label: "Premium",
      monthlyCents: 599,
      annualCents: 5990,
      limits: { workspaces: 2, members: 3, resumes: 4 },
      capabilities: {},
    },
  ],
};
const api = http.createServer((req, res) => {
  res.writeHead(routes[req.url] ? 200 : 404, {
    "Content-Type": "application/json",
  });
  res.end(JSON.stringify(routes[req.url] || {}));
});
let web, browser;
async function run() {
  fs.mkdirSync(output, { recursive: true });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  const server = http.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  const base = "http://127.0.0.1:" + port;
  web = spawn(
    process.execPath,
    [
      require.resolve("next/dist/bin/next"),
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(port),
    ],
    {
      cwd: path.resolve("apps/web"),
      stdio: "ignore",
      windowsHide: true,
      env: {
        ...process.env,
        NEXT_TELEMETRY_DISABLED: "1",
        NODE_ENV: "production",
        API_BASE_URL: "http://127.0.0.1:" + api.address().port,
        FRONTEND_BASE_URL: base,
      },
    },
  );
  for (let i = 0; i < 90; i++) {
    if (web.exitCode !== null) throw Error("Next start failed");
    if (
      await fetch(base + "/pricing")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await delay(1000);
  }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "saas15-ui-"));
  browser = spawn(
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    [
      "--headless=new",
      "--disable-background-networking",
      "--disable-gpu",
      "--no-first-run",
      "--disable-extensions",
      "--renderer-process-limit=1",
      "--no-default-browser-check",
      "--remote-debugging-pipe",
      "--user-data-dir=" + profile,
      "about:blank",
    ],
    {
      stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  );
  let sequence = 0,
    buffer = "";
  const pending = new Map();
  browser.stdio[4].setEncoding("utf8");
  browser.stdio[4].on("data", (data) => {
    buffer += data;
    const frames = buffer.split("\0");
    buffer = frames.pop();
    for (const frame of frames) {
      const msg = JSON.parse(frame);
      if (pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });
  function call(method, params = {}, sessionId) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(Error(method + " timeout")),
        Number(process.env.LOCAL_CDP_TIMEOUT_MS) || 60000,
      );
      pending.set(id, (message) => {
        clearTimeout(timeout);
        if (message.error) reject(Error(method));
        else resolve(message.result);
      });
      browser.stdio[3].write(
        JSON.stringify({ id, method, params, sessionId }) + "\0",
      );
    });
  }
  const { targetId } = await call("Target.createTarget", {
    url: "about:blank",
  });
  const { sessionId } = await call("Target.attachToTarget", {
    targetId,
    flatten: true,
  });
  const send = (method, params) => call(method, params, sessionId);
  await send("Network.setCookie", {
    url: base,
    name: "saas_session",
    value: "synthetic",
    httpOnly: true,
  });
  const records = [];
  for (const [name, route, label] of [
    [
      "subscription",
      "/subscription",
      blocks ? "Pedir orientação" : "Assistente de apoio",
    ],
    [
      "support",
      "/super-admin/support",
      availability ? "Sem verificação" : blocks ? "Monitorização operacional" : "Consulta de faturas",
    ],
    ["dashboard", "/workspace/sample/developer", "Orientação por IA"],
    ["pricing", "/pricing", "três dias"],
    ["connect", "/workspace/sample/settings", "Stripe Connect"],
    ["csv", "/workspace/sample/contacts", "Importar ou exportar CSV"],
    ["developer", "/workspace/sample/developer/integrations", "GitLab"],
  ]) {
    if (desktop && name !== "subscription") continue;
    if (availability && name !== "support") continue;
    if (
      blocks
        ? !["subscription", "support", "dashboard"].includes(name)
        : name === "dashboard"
    )
      continue;
    await fetch(base + route, {
      headers: { cookie: "saas_session=synthetic" },
      redirect: "manual",
    })
      .then((r) => r.arrayBuffer())
      .catch(() => {});
    for (const width of desktop ? [1366] : [390, 1366]) {
      await send("Network.setCookie", {
        url: base,
        name: "saas_session",
        value: "synthetic",
        httpOnly: true,
      });
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 900,
        deviceScaleFactor: 1,
        mobile: width < 500,
      });
      await send("Page.navigate", { url: base + route });
      await delay(1500);
      let state;
      for (let i = 0; i < (desktop || blocks ? 240 : 60); i++) {
        if (name === "pricing")
          await send("Runtime.evaluate", {
            expression:
              "document.querySelectorAll('details').forEach(item=>{if(item.textContent.includes('três dias'))item.open=true})",
          });
        const response = await send("Runtime.evaluate", {
          expression:
            "({ok:location.pathname===" +
            JSON.stringify(route) +
            " && !document.body.innerText.includes('A consultar') && document.body.innerText.includes(" +
            JSON.stringify(label) +
            "),width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight})",
          returnByValue: true,
        });
        state = response.result.value;
        if (state?.ok) break;
        await delay(1000);
      }
      if (!state?.ok) {
        console.log(
          name,
          width,
          "missing content",
          (
            await send("Runtime.evaluate", {
              expression:
                "[location.pathname,document.readyState,document.body.innerText.length]",
              returnByValue: true,
            })
          ).result.value,
        );
        process.exitCode = 1;
        continue;
      }
      if (name === "csv") {
        const expanded = (
          await send("Runtime.evaluate", {
            expression:
              "Array.from(document.querySelectorAll('details')).find(el=>el.querySelector('summary')?.innerText.includes('Importar ou exportar CSV'))?.setAttribute('open',''); ({width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight})",
            returnByValue: true,
          })
        ).result.value;
        Object.assign(state, expanded);
      }
      if (state.width > width) process.exitCode = 1;
      const { data } = await send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height: state.height, scale: 1 },
      });
      fs.writeFileSync(
        path.join(output, name + "-" + width + ".png"),
        Buffer.from(data, "base64"),
      );
      records.push({ name, width, ...state });
      console.log(name, width, state.width, state.height);
    }
  }
  fs.writeFileSync(
    path.join(output, "synthetic.json"),
    JSON.stringify(records, null, 2),
  );
  await send("Browser.close").catch(() => {});
}
run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => {
    browser?.kill();
    web?.kill();
    api.close();
  });
