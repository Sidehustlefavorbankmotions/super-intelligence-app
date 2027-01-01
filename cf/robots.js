const ROBOTS = [
  { id: "tvp", name: "Technical Strategy Engine", group: "Technical", description: "Existing technical strategy feed (tvp)." },
  { id: "ict", name: "ICT Strategy Engine", group: "ICT", description: "Existing ICT strategy feed (ict)." },
  { id: "si", name: "Scalping & Swing Engine", group: "Scalping / Swing", description: "Existing Super Intelligence scalping and swing feed (si)." },
  { id: "bd", name: "Strategy Board 28", group: "Strategy Board", description: "Existing 28-strategy strategy feed (bd)." },
  { id: "tb", name: "Time-Based Engine", group: "Time Based", description: "Existing time-based strategy feed (tb)." }
];

const ACCESS_PLANS = [
  { id: "starter", name: "Auto-Trader Starter", key: "sw:auto-trader-starter", priceUsd: 349, maxAccounts: 1, maxRobots: 1, description: "One MT5 account and one selected robot." },
  { id: "pro", name: "Auto-Trader Pro", key: "sw:auto-trader-pro", priceUsd: 549, maxAccounts: 3, maxRobots: 3, description: "Up to three MT5 accounts and three selected robots." },
  { id: "elite", name: "Auto-Trader Elite", key: "sw:auto-trader-elite", priceUsd: 949, maxAccounts: 999999, maxRobots: 5, description: "Unlimited MT5 accounts and access to all five robot engines." }
];

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }
});
const clean = (value, max = 160) => String(value ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);
const emailOf = user => clean(user && user.email, 254).toLowerCase();
async function sha256hex(value) {
  const bytes = new TextEncoder().encode(String(value || "").trim().toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
const isEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const now = () => Date.now();
const activeSql = "(status='active' AND (expires_at=0 OR expires_at>?))";

let schemaReady = false;
async function ensureRobotSchema(db) {
  if (schemaReady) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS si_robot_accounts (id TEXT PRIMARY KEY, owner_email TEXT NOT NULL, provider TEXT NOT NULL, provider_account_id TEXT NOT NULL UNIQUE, platform TEXT NOT NULL, broker_server TEXT NOT NULL, login_masked TEXT NOT NULL, label TEXT NOT NULL, declared_mode TEXT NOT NULL DEFAULT 'unknown', connection_status TEXT NOT NULL DEFAULT 'provisioning', active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS si_robot_accounts_owner ON si_robot_accounts(owner_email, created_at DESC)"),
    db.prepare("CREATE TABLE IF NOT EXISTS si_robot_pending (id TEXT PRIMARY KEY, owner_email TEXT NOT NULL, provider_transaction_id TEXT NOT NULL UNIQUE, broker_server TEXT NOT NULL, label TEXT NOT NULL, declared_mode TEXT NOT NULL DEFAULT 'unknown', created_at INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS si_robot_licences (id TEXT PRIMARY KEY, owner_email TEXT NOT NULL, robot_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', starts_at INTEGER NOT NULL, expires_at INTEGER NOT NULL DEFAULT 0, max_accounts INTEGER NOT NULL DEFAULT 1, max_robots INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, created_by TEXT NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS si_robot_licences_owner ON si_robot_licences(owner_email, robot_id, status)"),
    db.prepare("CREATE TABLE IF NOT EXISTS si_robot_subscriptions (id TEXT PRIMARY KEY, owner_email TEXT NOT NULL, account_id TEXT NOT NULL, robot_id TEXT NOT NULL, licence_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'setup_required', risk_pct REAL NOT NULL DEFAULT 0.25, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE(account_id, robot_id))"),
    db.prepare("CREATE INDEX IF NOT EXISTS si_robot_subscriptions_owner ON si_robot_subscriptions(owner_email, created_at DESC)"),
    db.prepare("CREATE TABLE IF NOT EXISTS si_robot_audit (id TEXT PRIMARY KEY, actor_email TEXT NOT NULL, owner_email TEXT NOT NULL, event TEXT NOT NULL, detail_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL)")
  ]);
  schemaReady = true;
}

async function syncCommerceLicences(env, db, email) {
  if (!env.SI_KV) return;
  const ent = await env.SI_KV.get("ent-" + await sha256hex(email) + ".json", "json") || { keys: {} };
  const keys = ent.keys || {};
  const ownerHash = (await sha256hex(email)).slice(0, 12);
  for (const plan of ACCESS_PLANS) {
    const expiry = Number(keys[plan.key] || 0);
    const id = "PLAN-" + ownerHash + "-" + plan.id.toUpperCase();
    if (!expiry) {
      await db.prepare("UPDATE si_robot_licences SET status='expired' WHERE id=? AND owner_email=?").bind(id, email).run();
      continue;
    }
    const active = expiry > now();
    await db.prepare("INSERT INTO si_robot_licences (id,owner_email,robot_id,status,starts_at,expires_at,max_accounts,max_robots,created_at,created_by) VALUES (?,?,? ,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,expires_at=excluded.expires_at,max_accounts=excluded.max_accounts,max_robots=excluded.max_robots")
      .bind(id, email, "*", active ? "active" : "expired", Math.max(0, expiry - 31 * 86400000), expiry, plan.maxAccounts, plan.maxRobots, now(), "existing-software-entitlement").run();
  }
}

async function audit(db, actor, owner, event, details = {}) {
  await db.prepare("INSERT INTO si_robot_audit (id,actor_email,owner_email,event,detail_json,created_at) VALUES (?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), actor, owner, event, JSON.stringify(details), now()).run();
}

function metaApiBase(env) {
  return String(env.METAAPI_PROVISIONING_URL || "https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai").replace(/\/+$/, "");
}

async function metaApiRequest(env, path, options = {}) {
  if (!env.METAAPI_TOKEN) throw new Error("PROVIDER_NOT_CONFIGURED");
  const response = await fetch(metaApiBase(env) + path, {
    method: options.method || "GET",
    headers: {
      "auth-token": String(env.METAAPI_TOKEN),
      "accept": "application/json",
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...(options.transactionId ? { "transaction-id": options.transactionId } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_) { data = {}; }
  if (!response.ok && response.status !== 202) {
    const error = new Error("METAAPI_REQUEST_FAILED");
    error.status = response.status;
    throw error;
  }
  return { status: response.status, data, retryAfter: response.headers.get("retry-after") || "" };
}

async function overview(db, email, env, admin) {
  const awaitEntitlements = env.SI_KV ? (await env.SI_KV.get("ent-" + await sha256hex(email) + ".json", "json") || { keys: {} }) : { keys: {} };
  const [accounts, licences, subscriptions, pending] = await Promise.all([
    db.prepare("SELECT id,provider,platform,broker_server,login_masked,label,declared_mode,connection_status,active,created_at,updated_at FROM si_robot_accounts WHERE owner_email=? ORDER BY created_at DESC").bind(email).all(),
    db.prepare("SELECT id,robot_id,status,starts_at,expires_at,max_accounts,max_robots,created_at FROM si_robot_licences WHERE owner_email=? ORDER BY created_at DESC").bind(email).all(),
    db.prepare("SELECT id,account_id,robot_id,licence_id,status,risk_pct,created_at,updated_at FROM si_robot_subscriptions WHERE owner_email=? ORDER BY created_at DESC").bind(email).all(),
    db.prepare("SELECT id,broker_server,label,declared_mode,created_at FROM si_robot_pending WHERE owner_email=? ORDER BY created_at DESC").bind(email).all()
  ]);
  const result = {
    user: { email },
    provider: { name: "MetaApi", configured: !!env.METAAPI_TOKEN },
    catalog: ROBOTS,
    accounts: accounts.results || [],
    licences: licences.results || [],
    subscriptions: subscriptions.results || [],
    pending: pending.results || [],
    accessPlans: ACCESS_PLANS.map(plan => ({
      id: plan.id, name: plan.name, key: plan.key, priceUsd: plan.priceUsd,
      maxAccounts: plan.maxAccounts, maxRobots: plan.maxRobots,
      description: plan.description,
      active: Number((awaitEntitlements && awaitEntitlements.keys && awaitEntitlements.keys[plan.key]) || 0) > now()
    })),
    admin: !!admin
  };
  if (admin) {
    const [customerCounts, recent] = await Promise.all([
      db.prepare("SELECT COUNT(DISTINCT owner_email) AS customers, COUNT(*) AS accounts FROM si_robot_accounts").all(),
      db.prepare("SELECT id,owner_email,robot_id,status,starts_at,expires_at,max_accounts,max_robots,created_at FROM si_robot_licences ORDER BY created_at DESC LIMIT 100").all()
    ]);
    result.adminSummary = (customerCounts.results || [])[0] || { customers: 0, accounts: 0 };
    result.adminLicences = recent.results || [];
  }
  return result;
}

function accountCreatePayload(details) {
  // MetaApi's secure end-user configuration link keeps broker credentials out of SI.
  return {
    name: details.label,
    server: details.server,
    platform: "mt5",
    magic: 0,
    type: "cloud-g2",
    manualTrades: false
  };
}

async function newConfigurationLink(env, providerAccountId) {
  const result = await metaApiRequest(env, "/users/current/accounts/" + encodeURIComponent(providerAccountId) + "/configuration-link?ttlInDays=3", { method: "PUT" });
  const link = String(result.data.configurationLink || "");
  if (!link.startsWith("https://app.metaapi.cloud/configure-trading-account-credentials/")) {
    throw new Error("CONFIGURATION_LINK_UNAVAILABLE");
  }
  return link;
}

async function saveProvisionedAccount(env, db, email, details, providerData, pendingId = "") {
  const providerAccountId = String(providerData.id || providerData._id || "");
  if (!providerAccountId) return json({ error: "MetaApi has not returned the new account identifier yet." }, 502);
  let account = await db.prepare("SELECT id FROM si_robot_accounts WHERE provider_account_id=? AND owner_email=?").bind(providerAccountId, email).first();
  const timestamp = now();
  let localId = account && account.id;
  if (!localId) {
    localId = crypto.randomUUID();
    await db.prepare("INSERT INTO si_robot_accounts (id,owner_email,provider,provider_account_id,platform,broker_server,login_masked,label,declared_mode,connection_status,active,created_at,updated_at) VALUES (?,?,?,?,?,?,'Awaiting secure setup',?,?,'credentials_required',1,?,?)")
      .bind(localId, email, "metaapi", providerAccountId, "mt5", details.server, details.label, details.declaredMode, timestamp, timestamp).run();
    await audit(db, email, email, "mt5_cloud_account_created", { accountId: localId, brokerServer: details.server, declaredMode: details.declaredMode });
  }
  if (pendingId) await db.prepare("DELETE FROM si_robot_pending WHERE id=? AND owner_email=?").bind(pendingId, email).run();
  let link = "";
  try { link = await newConfigurationLink(env, providerAccountId); } catch (_) {}
  const accountSummary = { id: localId, label: details.label, server: details.server, loginMasked: "Awaiting secure setup", status: "credentials_required", declaredMode: details.declaredMode };
  return json({
    ok: true,
    account: accountSummary,
    configurationLink: link || null,
    message: link
      ? "Cloud account created. Complete your broker login directly on MetaApi's secure page."
      : "Cloud account created. Generate a secure MetaApi login link from the account card."
  }, 201);
}

async function connectAccount(req, env, db, email) {
  if (!env.METAAPI_TOKEN) return json({ error: "Cloud MT5 connection is not configured yet. Add METAAPI_TOKEN as a Cloudflare Worker secret." }, 503);
  const body = await req.json().catch(() => ({}));
  const server = clean(body.server, 120);
  const label = clean(body.label || ("MT5 " + server), 80);
  const declaredMode = ["demo", "live"].includes(body.accountMode) ? body.accountMode : "unknown";
  if (!body.consent) return json({ error: "Please confirm the secure MetaApi setup disclosure." }, 400);
  if (!server || server.length < 3) return json({ error: "Enter the exact broker MT5 server name." }, 400);

  const licences = await db.prepare("SELECT COALESCE(MAX(max_accounts),0) AS cap FROM si_robot_licences WHERE owner_email=? AND " + activeSql)
    .bind(email, now()).first();
  const [used, pendingCount] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS n FROM si_robot_accounts WHERE owner_email=? AND active=1").bind(email).first(),
    db.prepare("SELECT COUNT(*) AS n FROM si_robot_pending WHERE owner_email=?").bind(email).first()
  ]);
  if (!licences || Number(licences.cap || 0) < 1) return json({ error: "An active robot licence is required before connecting an MT5 account." }, 403);
  if (Number(licences.cap) < 999999 && Number(used && used.n || 0) + Number(pendingCount && pendingCount.n || 0) >= Number(licences.cap)) return json({ error: "Your current licence account limit has been reached, including pending cloud connections." }, 403);

  const tx = crypto.randomUUID().replace(/-/g, "");
  const details = { server, label, declaredMode };
  try {
    const response = await metaApiRequest(env, "/users/current/accounts", {
      method: "POST",
      transactionId: tx,
      body: accountCreatePayload(details)
    });
    if (response.status === 202 || !response.data.id) {
      const pendingId = crypto.randomUUID();
      await db.prepare("INSERT INTO si_robot_pending (id,owner_email,provider_transaction_id,broker_server,label,declared_mode,created_at) VALUES (?,?,?,?,?,?,?)")
        .bind(pendingId, email, tx, server, label, declaredMode, now()).run();
      await audit(db, email, email, "mt5_cloud_account_pending", { pendingId, brokerServer: server });
      return json({ pending: true, pendingId, retryAfter: response.retryAfter || "", message: "MetaApi is preparing the account. Check again shortly; no broker password has been collected by Super Intelligence." }, 202);
    }
    return saveProvisionedAccount(env, db, email, details, response.data);
  } catch (error) {
    if (error.message === "PROVIDER_NOT_CONFIGURED") return json({ error: "MetaApi is not configured." }, 503);
    return json({ error: error.status === 401 ? "MetaApi rejected the server API token. Check the configured Worker secret." : "The cloud MT5 account could not be prepared. Verify the broker server name and MetaApi account quota." }, 502);
  }
}

async function checkPendingAccount(env, db, email, pendingId) {
  const pending = await db.prepare("SELECT id,provider_transaction_id,broker_server,label,declared_mode FROM si_robot_pending WHERE id=? AND owner_email=?")
    .bind(pendingId, email).first();
  if (!pending) return json({ error: "Pending MT5 setup was not found." }, 404);
  try {
    const details = { server: pending.broker_server, label: pending.label, declaredMode: pending.declared_mode };
    const response = await metaApiRequest(env, "/users/current/accounts", {
      method: "POST",
      transactionId: pending.provider_transaction_id,
      body: accountCreatePayload(details)
    });
    if (response.status === 202 || !response.data.id) {
      return json({ pending: true, pendingId, retryAfter: response.retryAfter || "", message: "MetaApi is still preparing this broker connection. Check again shortly." }, 202);
    }
    return saveProvisionedAccount(env, db, email, details, response.data, pendingId);
  } catch (_) {
    return json({ error: "Unable to check the pending MetaApi account setup. Try again later or contact support." }, 502);
  }
}

async function getAccountConfigurationLink(env, db, email, accountId) {
  const account = await db.prepare("SELECT id,provider_account_id,label FROM si_robot_accounts WHERE id=? AND owner_email=? AND active=1").bind(accountId, email).first();
  if (!account) return json({ error: "MT5 account not found." }, 404);
  try {
    const link = await newConfigurationLink(env, account.provider_account_id);
    return json({ ok: true, configurationLink: link, expiresInDays: 3 });
  } catch (_) {
    return json({ error: "Unable to generate a secure MetaApi login link." }, 502);
  }
}

async function refreshAccount(env, db, email, accountId) {
  const account = await db.prepare("SELECT id,provider_account_id FROM si_robot_accounts WHERE id=? AND owner_email=? AND active=1").bind(accountId, email).first();
  if (!account) return json({ error: "MT5 account not found." }, 404);
  try {
    const response = await metaApiRequest(env, "/users/current/accounts/" + encodeURIComponent(account.provider_account_id));
    const state = String(response.data.connectionStatus || response.data.state || "unknown").toLowerCase();
    const login = String(response.data.login || "");
    const masked = /^\d{4,20}$/.test(login) ? "••••" + login.slice(-4) : "";
    await db.prepare("UPDATE si_robot_accounts SET connection_status=?,login_masked=CASE WHEN ?<>'' THEN ? ELSE login_masked END,updated_at=? WHERE id=?")
      .bind(state, masked, masked, now(), accountId).run();
    return json({ ok: true, status: state });
  } catch (error) {
    return json({ error: error.status === 404 ? "The account is not available from the MetaApi provider." : "Unable to refresh the MetaApi connection status." }, 502);
  }
}

async function createSubscription(req, db, email) {
  const body = await req.json().catch(() => ({}));
  const accountId = clean(body.accountId, 80);
  const robotId = clean(body.robotId, 32);
  const riskPct = Number(body.riskPct);
  if (!ROBOTS.some(robot => robot.id === robotId)) return json({ error: "Unknown robot." }, 400);
  if (!Number.isFinite(riskPct) || riskPct < 0.1 || riskPct > 1) return json({ error: "Risk must be between 0.10% and 1.00% per trade for the initial pilot." }, 400);
  const account = await db.prepare("SELECT id FROM si_robot_accounts WHERE id=? AND owner_email=? AND active=1").bind(accountId, email).first();
  if (!account) return json({ error: "Connect an MT5 account first." }, 404);
  const licence = await db.prepare("SELECT id,robot_id,max_robots FROM si_robot_licences WHERE owner_email=? AND (robot_id=? OR robot_id='*') AND " + activeSql + " ORDER BY CASE WHEN robot_id=? THEN 0 ELSE 1 END, max_robots DESC, created_at DESC LIMIT 1")
    .bind(email, robotId, now(), robotId).first();
  if (!licence) return json({ error: "You do not have an active licence for this robot. Subscribe to an existing Auto-Trader package in the main marketplace first." }, 403);
  if (licence.robot_id === "*") {
    const used = await db.prepare("SELECT COUNT(DISTINCT robot_id) AS n FROM si_robot_subscriptions WHERE owner_email=? AND status IN ('setup_required','active')")
      .bind(email).first();
    if (Number(used && used.n || 0) >= Number(licence.max_robots || 1)) return json({ error: "Your subscription's active robot allowance is fully used. Upgrade your existing Auto-Trader package to select more robots." }, 403);
  }
  const id = crypto.randomUUID();
  try {
    await db.prepare("INSERT INTO si_robot_subscriptions (id,owner_email,account_id,robot_id,licence_id,status,risk_pct,created_at,updated_at) VALUES (?,?,?,?,?,'setup_required',?,?,?)")
      .bind(id, email, accountId, robotId, licence.id, riskPct, now(), now()).run();
  } catch (_) {
    return json({ error: "This account is already subscribed to that robot, or the subscription could not be saved." }, 409);
  }
  await audit(db, email, email, "robot_subscription_requested", { subscriptionId: id, robotId, accountId, riskPct });
  return json({ ok: true, subscription: { id, accountId, robotId, status: "setup_required", riskPct }, message: "Robot access is assigned. Automated execution remains disabled until the trade router is configured and demo-validated." }, 201);
}

async function grantLicence(req, env, db, actorEmail) {
  const body = await req.json().catch(() => ({}));
  const ownerEmail = clean(body.email, 254).toLowerCase();
  const robotId = clean(body.robotId, 32);
  const days = Number(body.days);
  const maxAccounts = Number(body.maxAccounts);
  const maxRobots = Number(body.maxRobots || 1);
  if (!isEmail(ownerEmail)) return json({ error: "Enter a valid customer email." }, 400);
  if (!ROBOTS.some(robot => robot.id === robotId)) return json({ error: "Unknown robot." }, 400);
  if (!Number.isInteger(days) || days < 0 || days > 3650) return json({ error: "Licence duration must be 0 (perpetual/admin grant) to 3650 days." }, 400);
  if (!Number.isInteger(maxAccounts) || maxAccounts < 1 || maxAccounts > 10) return json({ error: "Account limit must be between 1 and 10." }, 400);
  if (!Number.isInteger(maxRobots) || maxRobots < 1 || maxRobots > 5) return json({ error: "Robot allowance must be between 1 and 5." }, 400);
  const id = "SIL-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
  const timestamp = now();
  const expiresAt = days === 0 ? 0 : timestamp + days * 86400000;
  await db.prepare("INSERT INTO si_robot_licences (id,owner_email,robot_id,status,starts_at,expires_at,max_accounts,max_robots,created_at,created_by) VALUES (?,?,?,'active',?,?,?,?,?,?)")
    .bind(id, ownerEmail, robotId, timestamp, expiresAt, maxAccounts, maxRobots, timestamp, actorEmail).run();
  await audit(db, actorEmail, ownerEmail, "robot_licence_granted", { licenceId: id, robotId, days, maxAccounts, maxRobots });
  return json({ ok: true, licence: { id, email: ownerEmail, robotId, status: "active", expiresAt, maxAccounts, maxRobots } }, 201);
}

async function getRouterPreview(env, db) {
  if (!env.SI_KV) return json({ error: "The existing Super Intelligence KV feed store is not configured." }, 503);
  const [tvp, board, timeBased, confluence, subscriptions] = await Promise.all([
    env.SI_KV.get("tvps.json", "json"),
    env.SI_KV.get("board28.json", "json"),
    env.SI_KV.get("tbs.json", "json"),
    env.SI_KV.get("confl.json", "json"),
    db.prepare("SELECT s.robot_id,s.status AS subscription_status,a.connection_status,a.declared_mode FROM si_robot_subscriptions s JOIN si_robot_accounts a ON a.id=s.account_id AND a.owner_email=s.owner_email WHERE a.active=1").all()
  ]);
  const rows = subscriptions.results || [];
  const sourceRows = ROBOTS.map(robot => {
    const matching = rows.filter(row => row.robot_id === robot.id);
    return {
      robotId: robot.id,
      name: robot.name,
      subscriptions: matching.length,
      connectedAccounts: matching.filter(row => row.connection_status === "connected").length,
      activeSubscriptions: matching.filter(row => row.subscription_status === "active").length,
      demoAccounts: matching.filter(row => row.declared_mode === "demo").length,
      liveAccounts: matching.filter(row => row.declared_mode === "live").length
    };
  });
  const signals = [];
  const add = (source, signal, symbolOverride) => {
    if (!signal || !signal.id || !(Number(signal.entry) > 0) || !(Number(signal.sl) > 0)) return;
    const rawTargets = Array.isArray(signal.tp)
      ? signal.tp
      : [signal.tp1, signal.tp2, signal.tp3, signal.tp4, signal.tp];
    const targets = rawTargets.map(Number).filter(value => Number.isFinite(value) && value > 0);
    const direction = String(signal.dir || "").toLowerCase();
    if (!["buy", "sell"].includes(direction)) return;
    const symbol = String(symbolOverride || signal.sym || signal.pair || "").toUpperCase().replace(/[^A-Z0-9._-]/g, "").slice(0, 24);
    if (!symbol || !targets.length) return;
    const entry = Number(signal.entry), stopLoss = Number(signal.sl);
    const ordered = direction === "buy"
      ? stopLoss < entry && targets.every((value, index) => value > entry && (!index || value > targets[index - 1]))
      : stopLoss > entry && targets.every((value, index) => value < entry && (!index || value < targets[index - 1]));
    const createdAt = Number(signal.openedAt || signal.createdAt || signal.at || 0);
    const ageMs = createdAt > 0 ? Math.max(0, now() - createdAt) : null;
    const stale = ageMs === null || ageMs > 24 * 60 * 60 * 1000;
    const id = String(source + ":" + signal.id).replace(/[^A-Za-z0-9:_-]/g, "").slice(0, 120);
    signals.push({
      id, source, robotId: source, symbol, direction, timeframe: String(signal.tf || signal.timeframe || "").toUpperCase().slice(0, 8),
      entry, stopLoss, takeProfits: targets.slice(0, 4), targetCount: targets.length,
      createdAt: createdAt || null, ageMinutes: ageMs === null ? null : Math.floor(ageMs / 60000),
      state: stale ? "stale_or_undated" : !ordered ? "invalid_levels" : targets.length < 4 ? "needs_four_target_mapping" : "preview_ready"
    });
  };

  (tvp && tvp.list || []).filter(signal => signal.running).forEach(signal => {
    add(/^ict_/.test(String(signal.sg || "")) ? "ict" : /^si_/.test(String(signal.sg || "")) ? "si" : "tvp", signal);
  });
  (board && board.open || []).filter(signal => signal.status === "running").forEach(signal => add("bd", signal));
  (timeBased && timeBased.list || []).filter(signal => signal.status === "running").forEach(signal => add("tb", signal));
  (confluence && confluence.open || []).filter(signal => !signal.closedAt && signal.status === "running").forEach(signal => {
    add("cf", {
      id: signal.id, sym: signal.sym, dir: signal.dir, entry: signal.entry, sl: signal.sl,
      tp: signal.tps, openedAt: signal.openedAt, tf: signal.tf
    });
  });

  const deduped = Array.from(new Map(signals.map(signal => [signal.id, signal])).values())
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  const counts = {
    total: deduped.length,
    previewReady: deduped.filter(signal => signal.state === "preview_ready").length,
    staleOrUndated: deduped.filter(signal => signal.state === "stale_or_undated").length,
    invalidLevels: deduped.filter(signal => signal.state === "invalid_levels").length,
    needsFourTargetMapping: deduped.filter(signal => signal.state === "needs_four_target_mapping").length
  };
  return json({
    at: now(),
    mode: "read_only_preview",
    executionEnabled: false,
    note: "This is a read-only view of the existing strategy KV feeds. It does not create provider orders, publish webhooks or send trades.",
    counts,
    sources: sourceRows,
    signals: deduped.slice(0, 80)
  });
}

export async function handleRobotsApi(req, env, user, admin = false) {
  const email = emailOf(user);
  if (!email || !isEmail(email)) return json({ error: "Please sign in to Super Intelligence." }, 401);
  if (!env.DB) return json({ error: "The robot database is not configured. Bind the existing D1 database as DB." }, 503);
  await ensureRobotSchema(env.DB);
  await syncCommerceLicences(env, env.DB, email);
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  if (req.method === "GET" && path === "/api/robots/overview") return json(await overview(env.DB, email, env, admin));
  if (req.method === "GET" && path === "/api/robots/router/preview") {
    if (!admin) return json({ error: "Administrator access required." }, 403);
    return getRouterPreview(env, env.DB);
  }
  if (req.method === "POST" && path === "/api/robots/accounts/connect") {
    const licence = await env.DB.prepare("SELECT COUNT(*) AS n FROM si_robot_licences WHERE owner_email=? AND " + activeSql).bind(email, now()).first();
    if (!Number(licence && licence.n || 0)) return json({ error: "Subscribe to a robot first. An active robot licence is required." }, 403);
    return connectAccount(req, env, env.DB, email);
  }
  if (req.method === "GET" && path.startsWith("/api/robots/accounts/pending/")) {
    const pendingId = path.split("/")[5];
    return checkPendingAccount(env, env.DB, email, pendingId);
  }
  if (req.method === "GET" && path.startsWith("/api/robots/accounts/") && path.endsWith("/configuration-link")) {
    const accountId = path.split("/")[4];
    return getAccountConfigurationLink(env, env.DB, email, accountId);
  }
  if (req.method === "GET" && path.startsWith("/api/robots/accounts/") && path.endsWith("/status")) {
    const accountId = path.split("/")[4];
    return refreshAccount(env, env.DB, email, accountId);
  }
  if (req.method === "POST" && path === "/api/robots/subscriptions") return createSubscription(req, env.DB, email);
  if (req.method === "POST" && path === "/api/robots/admin/licences") {
    if (!admin) return json({ error: "Administrator access required." }, 403);
    return grantLicence(req, env, env.DB, email);
  }
  if (req.method === "GET" && path === "/api/robots/admin") {
    if (!admin) return json({ error: "Administrator access required." }, 403);
    const [accounts, licences, subscriptions] = await Promise.all([
      env.DB.prepare("SELECT id,owner_email,platform,broker_server,login_masked,label,declared_mode,connection_status,active,created_at FROM si_robot_accounts ORDER BY created_at DESC LIMIT 200").all(),
      env.DB.prepare("SELECT id,owner_email,robot_id,status,starts_at,expires_at,max_accounts,max_robots,created_at,created_by FROM si_robot_licences ORDER BY created_at DESC LIMIT 200").all(),
      env.DB.prepare("SELECT id,owner_email,account_id,robot_id,status,risk_pct,created_at FROM si_robot_subscriptions ORDER BY created_at DESC LIMIT 200").all()
    ]);
    return json({ accounts: accounts.results || [], licences: licences.results || [], subscriptions: subscriptions.results || [] });
  }
  return json({ error: "Robot endpoint not found." }, 404);
}

export const robotsPortalHtml = String.raw`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#101b23"><link rel="manifest" href="/robots/manifest.webmanifest">
<title>Super Intelligence Connect</title>
<style>
:root{color-scheme:dark;--bg:#0b141b;--panel:#14232d;--line:#29404c;--ink:#edf5f4;--muted:#9eb2b9;--teal:#40c5b5;--gold:#d9ae5d;--good:#55d49c;--bad:#ef7777}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at top,#173441 0,#0b141b 48%);color:var(--ink);font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
main{width:min(1100px,100%);margin:auto;padding:18px 16px 80px}.top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0 18px}.brand{font-weight:850;letter-spacing:.04em}.brand small{display:block;color:var(--muted);font-size:11px;letter-spacing:.16em}
button,input,select{font:inherit}button{border:1px solid var(--line);background:#1b303c;color:var(--ink);border-radius:10px;padding:11px 14px;font-weight:650;cursor:pointer}button.primary{background:var(--teal);color:#06201f;border-color:var(--teal)}button:disabled{opacity:.45;cursor:not-allowed}
.hero{background:linear-gradient(120deg,#153641,#172634 60%,#28231b);border:1px solid #35515d;border-radius:18px;padding:22px;margin-bottom:16px}.eyebrow{color:var(--teal);font-size:11px;letter-spacing:.18em;font-weight:800}.hero h1{font-size:clamp(26px,5vw,42px);line-height:1.05;margin:9px 0}.hero p,.muted{color:var(--muted)}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(245px,1fr));gap:12px}.panel{background:rgba(20,35,45,.94);border:1px solid var(--line);border-radius:15px;padding:16px;margin:12px 0}.panel h2{font-size:18px;margin:0 0 12px}.metric{font-size:25px;font-weight:800}.small{font-size:12px;color:var(--muted)}.pill{display:inline-block;border:1px solid var(--line);border-radius:99px;padding:3px 9px;font-size:11px;color:var(--muted)}.pill.good{color:var(--good);border-color:#34785c}.pill.warn{color:var(--gold);border-color:#7b663f}
form{display:grid;gap:10px}label{display:grid;gap:5px;color:var(--muted);font-size:12px}input,select{width:100%;min-width:0;border:1px solid var(--line);border-radius:9px;padding:11px;background:#0c1820;color:var(--ink)}.row{display:flex;gap:9px;align-items:center;flex-wrap:wrap}.row>*{flex:1}.check{display:flex;align-items:flex-start;gap:9px}.check input{width:auto;margin-top:3px}.robot{display:flex;flex-direction:column;gap:8px}.robot h3{margin:0;font-size:16px}.robot p{margin:0;color:var(--muted);font-size:13px}.status{padding:12px;background:#0d1b23;border:1px solid var(--line);border-radius:10px;margin-top:10px}.notice{border-left:3px solid var(--gold);background:#292519;padding:11px 13px;border-radius:0 9px 9px 0;color:#e4d7b8;font-size:13px;margin:12px 0}.error{color:var(--bad)}.success{color:var(--good)}.hidden{display:none!important}.tablewrap{overflow:auto}table{width:100%;border-collapse:collapse;font-size:13px}td,th{text-align:left;padding:9px;border-bottom:1px solid var(--line);white-space:nowrap}th{color:var(--muted);font-size:11px}.footer{color:var(--muted);font-size:11px;padding:16px 0}.install{display:none}@media(max-width:600px){main{padding:12px 12px 50px}.hero{padding:18px}.top{align-items:flex-start}.top button{padding:8px}.row>*{min-width:100%}}
</style></head><body><main>
<header class="top"><div class="brand">✦ SUPER INTELLIGENCE<small>CONNECT · ROBOT MARKETPLACE</small></div><button id="installBtn" class="install">Install app</button><a href="/" style="color:var(--muted);font-size:12px">Main platform ↗</a></header>
<section class="hero"><div class="eyebrow">CLOUD MT5 CONTROL CENTRE</div><h1>Your robots.<br>Your account. Your control.</h1><p>Connect an MT5 account, access licensed Super Intelligence strategies and manage your robot subscriptions from one place.</p><div class="row"><span class="pill">Website + Android-ready PWA</span><span class="pill">Cloud connection provider: MetaApi</span></div></section>
<div id="message" class="notice">Loading your Super Intelligence account…</div>
<section id="loginPanel" class="panel hidden"><h2>Sign in required</h2><p class="muted">Use your existing Super Intelligence account. New users can register on the main platform.</p><a href="/" style="color:var(--teal)">Open Super Intelligence and sign in ↗</a></section>
<div id="app" class="hidden"><div class="grid">
<section class="panel"><div class="small">CONNECTED MT5 ACCOUNTS</div><div class="metric" id="accountCount">0</div><div class="small">Cloud terminal connections</div></section>
<section class="panel"><div class="small">ACTIVE ROBOT LICENCES</div><div class="metric" id="licenceCount">0</div><div class="small">Entitlements assigned to your profile</div></section>
<section class="panel"><div class="small">ROBOT SUBSCRIPTIONS</div><div class="metric" id="subscriptionCount">0</div><div class="small">Selected account and strategy pairs</div></section></div>
<section class="panel"><h2>1 · Choose your existing Auto-Trader subscription</h2><p class="muted">These are the existing Super Intelligence software packages. Checkout and payment approval continue through your current website billing system; no second payment system is created.</p><div id="packages" class="grid"></div><button id="refreshAccess" type="button">Refresh paid access</button><p class="small">Starter: one robot and one account. Pro: up to three robots and three accounts. Elite: all five robot engines and up to ten accounts during the initial pilot. The prices are the current software catalogue prices.</p><p class="small"><a href="/" style="color:var(--teal)">Open the main Super Intelligence website ↗</a> · For offline payments, complete proof in the existing payment area, then return here and refresh.</p></section>
<section class="panel"><h2>2 · Your robot licences</h2><div id="licences" class="grid"></div><p class="small">Your plan is activated from the same paid entitlement that the existing Super Intelligence website creates when your order is approved or payment is verified.</p></section>
<section class="panel"><h2>3 · Connect your MT5 account</h2><p class="muted">Create a cloud account, then complete your MT5 login directly on MetaApi's secure configuration page. Your PC or phone does not need to keep MT5 open.</p>
<div class="notice">Secure credential hand-off: Super Intelligence does not ask for or receive your MT5 login or password. MetaApi generates a short-lived secure setup link; you enter your broker credentials directly on MetaApi's domain. MetaApi will hold the credential to operate the cloud terminal. Review its privacy, security and data-processing terms before proceeding.</div>
<form id="connectForm"><div class="row"><label>Exact MT5 broker server<input name="server" autocomplete="off" placeholder="e.g. Broker-Demo or Broker-Live" required></label><label>Account label<input name="label" placeholder="My MT5 account"></label></div>
<label>Account type (your declaration)<select name="accountMode"><option value="demo">Demo</option><option value="live">Live</option></select></label>
<label class="check"><input name="consent" type="checkbox" required><span>I understand that the secure setup link opens on MetaApi's domain, that MetaApi will process my MT5 credentials, and that a trading-enabled account can place trades.</span></label>
<button class="primary" id="connectBtn" type="submit">Create secure MT5 connection</button></form><div id="setupLink" class="status hidden"></div><div id="accounts" class="grid"></div></section>
<section class="panel"><h2>4 · Select your robots</h2><p class="muted">Choose only strategies for which your account has an active licence.</p><form id="subscribeForm"><label>MT5 account<select name="accountId" id="accountSelect" required></select></label><div id="robotCatalog" class="grid"></div>
<label>Risk per trade<select name="riskPct"><option value="0.10">0.10%</option><option value="0.25" selected>0.25%</option><option value="0.50">0.50%</option><option value="0.75">0.75%</option><option value="1.00">1.00%</option></select></label><button class="primary" type="submit">Add selected robot</button></form>
<div class="notice">Pilot status: licences and subscriptions can be registered, but automated copying is intentionally disabled until the execution router passes demo-account validation. No Start button will claim to trade before that integration is live.</div></section>
<section class="panel"><h2>5 · Your robot subscriptions</h2><div id="subscriptions"></div></section>
<div id="adminPanel" class="panel hidden"><h2>Administrator · Grant robot access</h2><form id="grantForm"><div class="row"><label>Customer email<input name="email" type="email" required></label><label>Robot<select name="robotId" id="grantRobot"></select></label></div>
<div class="row"><label>Duration in days<input name="days" type="number" min="0" max="3650" value="30" required></label><label>MT5 account limit<input name="maxAccounts" type="number" min="1" max="10" value="1" required></label></div><label>Robot allowance<input name="maxRobots" type="number" min="1" max="5" value="1" required></label><button class="primary">Grant licence</button></form><div id="adminOutput" class="small"></div><div class="row"><h3>Customer overview</h3><button id="refreshAdmin" type="button">Refresh admin data</button></div><div id="adminData" class="tablewrap muted">Admin data not loaded.</div><div class="row"><h3>Existing strategy feed preview</h3><button id="refreshRouter" type="button">Refresh signals</button></div><div class="small muted">Read-only inspection of the current TVP, ICT, SI, Strategy Board 28, Time-Based and Confluence feeds. This does not send trades.</div><div id="routerData" class="tablewrap muted">Signal preview not loaded.</div></div>
</div><div class="footer">Super Intelligence Connect is an account-management and software-access interface. Trading involves substantial risk. Past or simulated performance does not guarantee future results. Cloud execution is not activated in this pilot build.</div>
</main><script>
(function(){
const $=id=>document.getElementById(id),esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let state=null,selectedRobot="",adminState=null,routerPreview=null;
function msg(t,kind){$("message").textContent=t;$("message").className="notice "+(kind||"");}
async function api(path,body){const r=await fetch(path,{method:body?"POST":"GET",credentials:"same-origin",headers:body?{"content-type":"application/json"}:{},body:body?JSON.stringify(body):undefined,cache:"no-store"});const j=await r.json().catch(()=>({error:"Unexpected server response"}));if(!r.ok)throw new Error(j.error||("Request failed: "+r.status));return j;}
function activeLicence(x){return x.status==="active"&&(!x.expires_at||x.expires_at>Date.now());}
function licenceFor(id){
  if((state.licences||[]).some(x=>x.robot_id===id&&activeLicence(x)))return true;
  const plans=(state.licences||[]).filter(x=>x.robot_id==="*"&&activeLicence(x));
  if(!plans.length)return false;
  const allowance=Math.max(...plans.map(x=>Number(x.max_robots||1)));
  const used=new Set((state.subscriptions||[]).filter(x=>["setup_required","active"].includes(x.status)).map(x=>x.robot_id)).size;
  return used<allowance;
}
function render(){
$("accountCount").textContent=state.accounts.length;$("licenceCount").textContent=state.licences.filter(x=>x.status==="active"&&(!x.expires_at||x.expires_at>Date.now())).length;$("subscriptionCount").textContent=state.subscriptions.length;
$("packages").innerHTML=(state.accessPlans||[]).map(p=>'<div class="panel robot"><div class="row"><h3>'+esc(p.name)+'</h3><span class="pill '+(p.active?"good":"warn")+'">'+(p.active?"Active":"Not subscribed")+'</span></div><div class="metric">$'+Number(p.priceUsd).toFixed(2)+'<span class="small"> / month</span></div><p>'+esc(p.description)+'</p><p class="small">'+(Number(p.maxAccounts)>=999999?'Unlimited':esc(p.maxAccounts))+' account(s) · '+esc(p.maxRobots)+' robot slot(s)</p><button class="primary" data-buy-plan="'+esc(p.id)+'" '+(p.active?"disabled":"")+'>'+(p.active?"Subscription active":"Subscribe through existing checkout")+'</button></div>').join("");
$("licences").innerHTML=state.licences.length?state.licences.map(x=>'<div class="panel robot"><h3>'+esc(x.robot_id==="*"?"Auto-Trader package":(state.catalog.find(r=>r.id===x.robot_id)||{}).name||x.robot_id)+'</h3><span class="pill '+(x.status==="active"?"good":"warn")+'">'+esc(x.status)+'</span><p>Licence reference: '+esc(x.id)+'</p><p>Expires: '+(x.expires_at?new Date(x.expires_at).toLocaleDateString():"No expiry")+'</p><p>Accounts: '+(Number(x.max_accounts)>=999999?'Unlimited':esc(x.max_accounts))+' · Robots: '+esc(x.max_robots||1)+'</p></div>').join(""):'<p class="muted">No active robot licences. Subscribe to one of the existing Auto-Trader packages above.</p>';
const accountCards=state.accounts.map(a=>'<div class="panel robot"><div class="row"><h3>'+esc(a.label)+'</h3><span class="pill '+(a.connection_status==="connected"?"good":"warn")+'">'+esc(a.connection_status)+'</span></div><p>'+esc(a.platform.toUpperCase())+' · '+esc(a.login_masked)+' · '+esc(a.broker_server)+'</p><p class="small">Declared account type: '+esc(a.declared_mode)+' · Added '+new Date(a.created_at).toLocaleString()+'</p><div class="row"><button data-config="'+esc(a.id)+'">Secure login / reset link</button><button data-refresh="'+esc(a.id)+'">Refresh status</button></div></div>').join("");
const pendingCards=(state.pending||[]).map(p=>'<div class="panel robot"><div class="row"><h3>'+esc(p.label)+'</h3><span class="pill warn">Preparing</span></div><p>'+esc(p.broker_server)+' · awaiting MetaApi provisioning</p><button data-pending="'+esc(p.id)+'">Check preparation status</button></div>').join("");
$("accounts").innerHTML=accountCards+pendingCards||'<p class="muted">No MT5 accounts connected yet.</p>';
$("accountSelect").innerHTML=state.accounts.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.label)+' · '+esc(a.login_masked)+'</option>').join("")||'<option value="">Connect an MT5 account first</option>';
$("robotCatalog").innerHTML=state.catalog.map(r=>'<label class="panel robot"><span><input type="radio" name="robotId" value="'+esc(r.id)+'" '+(selectedRobot===r.id?'checked':'')+' '+(licenceFor(r.id)?'':'disabled')+' style="width:auto;margin-right:7px">'+esc(r.name)+'</span><p>'+esc(r.description)+'</p><span class="pill '+(licenceFor(r.id)?"good":"warn")+'">'+(licenceFor(r.id)?"Licence active":"Licence required")+'</span></label>').join("");
$("subscriptions").innerHTML=state.subscriptions.map(s=>'<div class="status"><b>'+esc((state.catalog.find(r=>r.id===s.robot_id)||{}).name||s.robot_id)+'</b><p class="small">Account '+esc(s.account_id)+' · Risk '+esc(s.risk_pct)+'% · '+esc(s.status)+'</p></div>').join("")||'<p class="muted">No robots subscribed yet.</p>';
if(state.admin){$("adminPanel").classList.remove("hidden");$("grantRobot").innerHTML=state.catalog.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.name)+'</option>').join("");renderAdmin();}
}
function renderAdmin(){
  if(!state||!state.admin||!adminState)return;
  const accounts=adminState.accounts||[], licences=adminState.licences||[], subscriptions=adminState.subscriptions||[];
  const customerCount=new Set(accounts.map(a=>a.owner_email)).size;
  let html='<p class="small">Customers: <b>'+esc(customerCount)+'</b> · MT5 accounts: <b>'+esc(accounts.length)+'</b> · Licences: <b>'+licences.length+'</b> · Robot subscriptions: <b>'+subscriptions.length+'</b></p>';
  html+='<h3>Connected accounts</h3><table><thead><tr><th>Customer</th><th>Account</th><th>Broker</th><th>Status</th><th>Mode declared</th></tr></thead><tbody>';
  html+=accounts.map(a=>'<tr><td>'+esc(a.owner_email)+'</td><td>'+esc(a.login_masked)+' · '+esc(a.label)+'</td><td>'+esc(a.broker_server)+'</td><td>'+esc(a.connection_status)+'</td><td>'+esc(a.declared_mode)+'</td></tr>').join("");
  html+='</tbody></table><h3>Licences</h3><table><thead><tr><th>Customer</th><th>Robot</th><th>Status</th><th>Expiry</th><th>Accounts / robots</th></tr></thead><tbody>';
  html+=licences.map(x=>'<tr><td>'+esc(x.owner_email)+'</td><td>'+esc(x.robot_id)+'</td><td>'+esc(x.status)+'</td><td>'+(x.expires_at?new Date(x.expires_at).toLocaleDateString():"No expiry")+'</td><td>'+esc(x.max_accounts)+' / '+esc(x.max_robots||1)+'</td></tr>').join("");
  html+='</tbody></table><h3>Robot subscriptions</h3><table><thead><tr><th>Customer</th><th>Robot</th><th>Risk</th><th>Status</th></tr></thead><tbody>';
  html+=subscriptions.map(x=>'<tr><td>'+esc(x.owner_email)+'</td><td>'+esc(x.robot_id)+'</td><td>'+esc(x.risk_pct)+'%</td><td>'+esc(x.status)+'</td></tr>').join("");
  html+='</tbody></table>';
  $("adminData").innerHTML=html;
}
async function refreshAdmin(){adminState=await api("/api/robots/admin");renderAdmin();}
function renderRouterPreview(){
  if(!routerPreview){$("routerData").textContent="Signal preview not loaded.";return;}
  const c=routerPreview.counts||{};
  let html='<p class="small">Mode: <b>READ ONLY</b> · Active signals: <b>'+esc(c.total||0)+'</b> · Four-target ready: <b>'+esc(c.previewReady||0)+'</b> · Stale/undated: <b>'+esc(c.staleOrUndated||0)+'</b> · Invalid levels: <b>'+esc(c.invalidLevels||0)+'</b> · Target mapping required: <b>'+esc(c.needsFourTargetMapping||0)+'</b></p>';
  html+='<table><thead><tr><th>Source</th><th>Subscriptions</th><th>Connected accounts</th><th>Active</th></tr></thead><tbody>';
  html+=(routerPreview.sources||[]).map(x=>'<tr><td>'+esc(x.robotId)+'</td><td>'+esc(x.subscriptions)+'</td><td>'+esc(x.connectedAccounts)+'</td><td>'+esc(x.activeSubscriptions)+'</td></tr>').join("");
  html+='</tbody></table><h4>Latest signals</h4><table><thead><tr><th>Source</th><th>Instrument</th><th>Direction</th><th>Entry</th><th>SL</th><th>Targets</th><th>Age (min)</th><th>Readiness</th></tr></thead><tbody>';
  html+=(routerPreview.signals||[]).slice(0,50).map(x=>'<tr><td>'+esc(x.source)+'</td><td>'+esc(x.symbol)+'</td><td>'+esc(x.direction.toUpperCase())+'</td><td>'+esc(x.entry)+'</td><td>'+esc(x.stopLoss)+'</td><td>'+esc(x.takeProfits.join(" / "))+'</td><td>'+esc(x.ageMinutes===null?"unknown":x.ageMinutes)+'</td><td>'+esc(x.state)+'</td></tr>').join("");
  html+='</tbody></table><p class="small muted">Feed snapshot: '+new Date(routerPreview.at).toLocaleString()+' · '+esc(routerPreview.note)+'</p>';
  $("routerData").innerHTML=html;
}
async function refreshRouter(){routerPreview=await api("/api/robots/router/preview");renderRouterPreview();}
async function load(){try{const me=await api("/api/me");if(!me.user){$("loginPanel").classList.remove("hidden");msg("Sign in with your existing Super Intelligence account to manage robot licences.");return;}
state=await api("/api/robots/overview");$("app").classList.remove("hidden");render();if(state.admin)await refreshAdmin();msg("Signed in as "+(me.user.name||me.user.email)+". "+(state.provider.configured?"MetaApi cloud provider configured.":"MetaApi cloud provider secret is not configured yet."),state.provider.configured?"success":"");
}catch(e){msg(e.message,"error");}}
function showSetupLink(link){const host="https://app.metaapi.cloud/configure-trading-account-credentials/";if(!link||String(link).indexOf(host)!==0)return;$("setupLink").classList.remove("hidden");$("setupLink").innerHTML='<b>Secure setup link ready</b><p class="small">This link expires after three days. Your MT5 credentials are entered directly on MetaApi.</p><a style="color:var(--teal);font-weight:700" target="_blank" rel="noopener noreferrer" href="'+esc(link)+'">Complete secure MT5 setup ↗</a>';}
$("connectForm").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.target);const body={server:f.get("server"),label:f.get("label"),accountMode:f.get("accountMode"),consent:f.get("consent")==="on"};$("connectBtn").disabled=true;try{const d=await api("/api/robots/accounts/connect",body);e.target.reset();if(d.configurationLink)showSetupLink(d.configurationLink);else if(d.pending){$("setupLink").classList.remove("hidden");$("setupLink").innerHTML='<b>MetaApi is preparing the broker connection.</b><p class="small">Check the setup again shortly.</p><button data-pending="'+esc(d.pendingId)+'">Check preparation status</button>';}msg(d.message||"Cloud MT5 connection created.");state=await api("/api/robots/overview");render();}catch(x){msg(x.message,"error");}finally{$("connectBtn").disabled=false;}});
$("subscribeForm").addEventListener("change",e=>{if(e.target.name==="robotId")selectedRobot=e.target.value;});
$("subscribeForm").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.target),robotId=f.get("robotId");if(!robotId){msg("Select a licensed robot first.","error");return;}try{await api("/api/robots/subscriptions",{accountId:f.get("accountId"),robotId,riskPct:Number(f.get("riskPct"))});state=await api("/api/robots/overview");render();msg("Robot subscription registered. Execution remains disabled pending demo validation.");}catch(x){msg(x.message,"error");}});
$("accounts").addEventListener("click",async e=>{const cfg=e.target.closest("[data-config]"),ref=e.target.closest("[data-refresh]"),pend=e.target.closest("[data-pending]");if(!cfg&&!ref&&!pend)return;const b=cfg||ref||pend;b.disabled=true;try{let d;if(cfg){d=await api("/api/robots/accounts/"+encodeURIComponent(cfg.dataset.config)+"/configuration-link");showSetupLink(d.configurationLink);msg("Secure MetaApi setup link generated.");}else if(ref){await api("/api/robots/accounts/"+encodeURIComponent(ref.dataset.refresh)+"/status");state=await api("/api/robots/overview");render();msg("MT5 connection status refreshed.");}else{d=await api("/api/robots/accounts/pending/"+encodeURIComponent(pend.dataset.pending));if(d.configurationLink)showSetupLink(d.configurationLink);else msg(d.message||"MetaApi is still preparing the account.");state=await api("/api/robots/overview");render();}}catch(x){msg(x.message,"error");}finally{b.disabled=false;}});
$("grantForm").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.target);try{const d=await api("/api/robots/admin/licences",{email:f.get("email"),robotId:f.get("robotId"),days:Number(f.get("days")),maxAccounts:Number(f.get("maxAccounts")),maxRobots:Number(f.get("maxRobots"))});$("adminOutput").textContent="Licence granted: "+d.licence.id+" · "+d.licence.email;state=await api("/api/robots/overview");render();await refreshAdmin();msg("Robot licence granted.");}catch(x){$("adminOutput").textContent=x.message;msg(x.message,"error");}});
$("refreshAdmin").addEventListener("click",async()=>{const b=$("refreshAdmin");b.disabled=true;try{await refreshAdmin();msg("Admin account and licence data refreshed.");}catch(x){msg(x.message,"error");}finally{b.disabled=false;}});
$("refreshRouter").addEventListener("click",async()=>{const b=$("refreshRouter");b.disabled=true;try{await refreshRouter();msg("Existing strategy feed preview refreshed. No trades were sent.");}catch(x){msg(x.message,"error");}finally{b.disabled=false;}});
$("packages").addEventListener("click",async e=>{const b=e.target.closest("[data-buy-plan]");if(!b)return;const plan=(state.accessPlans||[]).find(x=>x.id===b.dataset.buyPlan);if(!plan)return;b.disabled=true;try{const cfg=await api("/api/config");const method=cfg.autoPay?"NOWPayments":cfg.paystackReady?"Card / EFT":"Manual EFT";const order=await api("/api/x?a=order",{key:plan.key,label:plan.name,amount:plan.priceUsd,per:"/mo",kind:"software",method});if(order.paymentUrl){window.location.assign(order.paymentUrl);return;}const ref=order.order&&order.order.id?order.order.id:"";msg("Order created "+(ref?"("+ref+") ":"")+". Complete payment and upload proof in the existing Super Intelligence payment workflow. Robot access activates only after approval.");}catch(x){msg(x.message,"error");}finally{b.disabled=false;}});
$("refreshAccess").addEventListener("click",async()=>{const b=$("refreshAccess");b.disabled=true;try{state=await api("/api/robots/overview");render();msg("Paid entitlements refreshed from your existing Super Intelligence account.");}catch(x){msg(x.message,"error");}finally{b.disabled=false;}});
if("serviceWorker"in navigator)navigator.serviceWorker.register("/robots/sw.js",{scope:"/robots/"}).catch(()=>{});
let promptEvent=null;window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();promptEvent=e;$("installBtn").style.display="inline-block";});$("installBtn").addEventListener("click",async()=>{if(promptEvent){promptEvent.prompt();await promptEvent.userChoice;promptEvent=null;}});
load();
})();
</script></body></html>`;

export const robotsManifest = JSON.stringify({
  name: "Super Intelligence Connect",
  short_name: "SI Connect",
  start_url: "/robots/",
  scope: "/robots/",
  display: "standalone",
  background_color: "#0b141b",
  theme_color: "#101b23",
  description: "Manage Super Intelligence robot licences and cloud MT5 connections.",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }
  ]
});

export const robotsServiceWorker = String.raw`const CACHE="si-connect-shell-v1";
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(["/robots/","/robots/manifest.webmanifest"])).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{const u=new URL(event.request.url);if(event.request.method!=="GET"||u.pathname.startsWith("/api/"))return;event.respondWith(fetch(event.request).catch(()=>caches.match(event.request).then(r=>r||caches.match("/robots/"))));});`;
