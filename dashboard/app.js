const express = require("express");
const app = express();
const fileUpload = require("express-fileupload");
const rateLimit = require("express-rate-limit");
const fs = require("fs-extra");
const path = require("path");
const eta = require("eta");
const bodyParser = require("body-parser");
const cookieParser = require("cookie-parser");
const http = require("http");
const { execSync } = require('child_process');
const { registerCodeAgentRoutes } = require("./codeAgent");
const { registerInboxRoutes } = require("./inboxRoutes");
const accountSwitchManager = require("../bot/login/accountSwitch.js");
const server = http.createServer(app);

// ————————————————— LIVE CONSOLE STREAM ————————————————— //
// Tee process.stdout/stderr so every console line is broadcast to
// connected dashboard clients via Server-Sent Events.
const __sseClients = new Set();
const __consoleHistory = [];
const __HISTORY_MAX = 500;
const __ANSI_RE = /\x1b\[[0-9;]*m/g;
global.__dashboardLogSeq = global.__dashboardLogSeq || 0;

function __broadcastLogLine(raw) {
        const text = String(raw).replace(/\r/g, "");
        if (!text || text === "\n") return;
        const clean = text.replace(__ANSI_RE, "");
        const lines = clean.split("\n").filter(Boolean);
        for (const line of lines) {
                const entry = { id: ++global.__dashboardLogSeq, line, ts: Date.now() };
                __consoleHistory.push(entry);
                if (__consoleHistory.length > __HISTORY_MAX) __consoleHistory.shift();
                const payload = `data: ${JSON.stringify(entry)}\n\n`;
                for (const res of __sseClients) {
                        try { res.write(payload); } catch {}
                }
        }
}

global.__dashboardBroadcastLogLine = __broadcastLogLine;
global.dashboardLogStream = (line) => {
        if (typeof global.__dashboardBroadcastLogLine === "function")
                global.__dashboardBroadcastLogLine(line + "\n");
};

if (!global.__dashboardStdoutPatched) {
        global.__dashboardStdoutPatched = true;
        const _wrapWrite = (stream) => {
                const orig = stream.write.bind(stream);
                stream.write = function (chunk, enc, cb) {
                        try {
                                if (typeof global.__dashboardBroadcastLogLine === "function")
                                        global.__dashboardBroadcastLogLine(chunk);
                        } catch {}
                        return orig(chunk, enc, cb);
                };
        };
        _wrapWrite(process.stdout);
        _wrapWrite(process.stderr);
}

// ————————————————— FS EXPLORER HELPERS ————————————————— //
const __FX_BLOCKED = new Set(["node_modules", ".git", ".cache", ".upm", ".replit_cache", "account.txt", "account.txt2"]);
function __resolveSafe(rel) {
        const base = process.cwd();
        const cleaned = String(rel || "").replace(/\\/g, "/").replace(/^\/+/, "");
        const abs = path.resolve(base, cleaned);
        if (abs !== base && !abs.startsWith(base + path.sep)) {
                const e = new Error("Path is outside the project directory.");
                e.code = "EBADPATH";
                throw e;
        }
        const segs = cleaned.split("/").filter(Boolean);
        if (segs.some(s => __FX_BLOCKED.has(s))) {
                const e = new Error("This path is protected and cannot be accessed.");
                e.code = "EBLOCKED";
                throw e;
        }
        return abs;
}

module.exports = async (api) => {
        // When api is null (login failed), the dashboard still starts so appstate can be uploaded.
        // DB routes are guarded with global.db?.* so they degrade gracefully.

        const { utils } = global;
        const botRuntime = global.KuRuMiV3;
        if (!botRuntime) {
                throw new Error("Bot runtime is not initialized");
        }
        const { config } = botRuntime;
        const BOT_PROFILE_CACHE_MS = 30 * 60 * 1000;
        let botProfileCache = { profile: null, expiresAt: 0 };
        let botProfilePromise;
        const getBotProfile = () => {
                if (!api) return Promise.resolve(null);
                if (botProfileCache.expiresAt > Date.now())
                        return Promise.resolve(botProfileCache.profile);
                if (!botProfilePromise) {
                        botProfilePromise = (async () => {
                                let botID;
                                try {
                                        botID = String(api.getCurrentUserID?.() || "");
                                } catch (error) {
                                        console.error("[dashboard] bot ID lookup failed:", error.message);
                                        return null;
                                }
                                if (!botID) return null;

                                const profile = {
                                        id: botID,
                                        uid: botID,
                                        name: config.nickNameBot || "Bot account",
                                        profileUrl: `https://www.facebook.com/profile.php?id=${encodeURIComponent(botID)}`,
                                        avatarUrl: ""
                                };

                                if (typeof api.getUserInfo === "function") {
                                        try {
                                                const info = await api.getUserInfo(botID);
                                                const user = info?.[botID];
                                                if (typeof user?.name === "string" && user.name.trim())
                                                        profile.name = user.name.trim();
                                                if (typeof user?.profileUrl === "string" && user.profileUrl.startsWith("https://"))
                                                        profile.profileUrl = user.profileUrl;
                                                if (typeof user?.thumbSrc === "string" && user.thumbSrc.startsWith("https://"))
                                                        profile.avatarUrl = user.thumbSrc;
                                        } catch (error) {
                                                console.error("[dashboard] bot profile lookup failed:", error.message);
                                        }
                                }

                                if (typeof api.getAvatarUser === "function") {
                                        try {
                                                const avatars = await api.getAvatarUser(botID);
                                                const avatar = avatars?.[botID];
                                                const avatarUrl = typeof avatar === "string" ? avatar : avatar?.url;
                                                if (typeof avatarUrl === "string" && avatarUrl.startsWith("https://"))
                                                        profile.avatarUrl = profile.avatarUrl || avatarUrl;
                                        } catch (error) {
                                                console.error("[dashboard] bot avatar lookup failed:", error.message);
                                        }
                                }
                                return profile;
                        })().then(profile => {
                                botProfileCache = { profile, expiresAt: Date.now() + BOT_PROFILE_CACHE_MS };
                                return profile;
                        }).catch(error => {
                                console.error("[dashboard] bot profile unavailable:", error.message);
                                botProfileCache = { profile: null, expiresAt: Date.now() + BOT_PROFILE_CACHE_MS };
                                return null;
                        }).finally(() => {
                                botProfilePromise = null;
                        });
                }
                return botProfilePromise;
        };

        const etaViews = path.join(__dirname, "views");
        eta.configure({
                useWith: true,
                cache: false,
                includeFile: (filePath, options) => {
                        const includePath = path.resolve(etaViews, filePath);
                        if (!includePath.startsWith(etaViews + path.sep)) {
                                throw new Error("Template include is outside the dashboard views directory.");
                        }
                        return eta.renderFile(includePath, options);
                }
        });

        app.set("views", etaViews);
        app.engine("eta", (filePath, options, callback) => {
                try {
                        const template = fs.readFileSync(filePath, "utf8");
                        const html = eta.render(template, options);
                        callback(null, html);
                } catch (err) {
                        callback(err);
                }
        });
        app.set("view engine", "eta");

        app.use(bodyParser.json());
        app.use(bodyParser.urlencoded({ extended: true }));
        app.use(cookieParser());

        // Add express-session for password protection
        const session = require('express-session');
        app.use(session({
                secret: process.env.SESSION_SECRET || 'development-dashboard-session-secret',
                resave: false,
                saveUninitialized: false,
                cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 } // 24 hours
        }));

        // public folder 
        app.use("/css", express.static(`${__dirname}/css`));
        app.use("/js", express.static(`${__dirname}/js`));
        app.use("/images", express.static(`${__dirname}/images`));
        app.use("/assets/images", express.static(path.join(__dirname, "..", "assets", "images")));

        app.use(fileUpload());

        app.use(function (req, res, next) {
                res.locals.__dirname = __dirname;
                next();
        });

        // ————————————————— MIDDLEWARE ————————————————— //
        const createLimiter = (ms, max) => rateLimit({
                windowMs: ms,
                max,
                handler: (req, res) => {
                        res.status(429).send({
                                status: "error",
                                message: "Too many requests"
                        });
                }
        });


        const passwordAuth = require("./middleware/passwordAuth")(config);
        const requireSensitiveDashboardAuth = (req, res, next) => {
                const protection = global.KuRuMiV3.config.dashBoard?.passwordProtection;
                if (protection?.enable !== true || req.session?.authenticated !== true)
                        return res.status(403).json({ error: "Enable Dashboard password protection and sign in before managing account cookies." });
                next();
        };
        const countValidThreads = async () => {
                if (!global.db?.threadsData) return 0;
                const threads = await global.db.threadsData.getAll();
                return threads.filter(thread => thread?.threadID != null && String(thread.threadID).length > 15).length;
        };

        // Public keep-alive endpoint (used by hosts like Render/Railway and the self-ping below)
        app.get("/ping", (req, res) => res.send("pong"));

        // Protect dashboard pages and APIs. Only login and its static assets stay public.
        app.use((req, res, next) => {
                const skipAuth = req.path.startsWith('/css/') ||
                                                                                req.path.startsWith('/js/') ||
                                                                                req.path.startsWith('/images/');

                if (skipAuth) {
                        return next();
                }

                return passwordAuth(req, res, next);
        });

        // Add dashboard route
        app.get("/dashboard", async (req, res) => {
                const botProfile = await getBotProfile();
                try {
                        const totalThread = await countValidThreads();
                        const totalUser = global.db?.usersData ? (await global.db.usersData.getAll()).length : 0;

                        res.render("dashboard", {
                                totalThreads: totalThread,
                                totalUsers: totalUser,
                                config: config,
                                botProfile
                        });
                } catch (error) {
                        console.error("Dashboard error:", error);
                        res.render("dashboard", {
                                totalThreads: 0,
                                totalUsers: 0,
                                config: config,
                                botProfile
                        });
                }
        });

        registerCodeAgentRoutes(app);
        registerInboxRoutes(app);

        app.get("/api/dm-settings", requireSensitiveDashboardAuth, (req, res) => {
                res.json({ enabled: global.KuRuMiV3.config?.antiInbox !== true });
        });

        app.post("/api/dm-settings", requireSensitiveDashboardAuth, async (req, res) => {
                const { enabled } = req.body || {};
                if (typeof enabled !== "boolean")
                        return res.status(400).json({ error: "enabled must be a boolean." });

                try {
                        const configPath = path.join(process.cwd(), "config.json");
                        const persistedConfig = JSON.parse(await fs.readFile(configPath, "utf8"));
                        if (!persistedConfig || typeof persistedConfig !== "object" || Array.isArray(persistedConfig))
                                throw new Error("config.json must contain a JSON object.");

                        persistedConfig.antiInbox = !enabled;
                        await fs.writeFile(configPath, JSON.stringify(persistedConfig, null, 2), "utf8");
                        config.antiInbox = persistedConfig.antiInbox;
                        global.KuRuMiV3.config.antiInbox = persistedConfig.antiInbox;
                        res.json({ success: true, enabled });
                } catch (error) {
                        console.error("Could not save DM reply setting:", error);
                        res.status(500).json({ error: "Could not save the DM reply setting to config.json." });
                }
        });

        app.get("/api/approvals", async (req, res) => {
                if (!api || typeof api.getThreadList !== "function" || !global.db?.globalData) {
                        return res.status(503).json({ error: "Approval status is unavailable until the bot and database are ready." });
                }

                try {
                        const approvedData = await global.db.globalData.get("approved", "data", {});
                        const approved = new Set((Array.isArray(approvedData?.approved) ? approvedData.approved : []).map(String));
                        const threads = await api.getThreadList(100, null, ["INBOX"]);
                        if (!Array.isArray(threads))
                                throw new Error("FCA returned an invalid conversation list.");

                        const approvalEnabled = Boolean(config.approval);
                        const groups = threads.filter(thread =>
                                Boolean(thread.isGroup ?? ((thread.participantIDs || thread.participants || []).length > 2))
                        ).map(thread => {
                                const threadID = String(thread.threadID || "");
                                const isApproved = approved.has(threadID);
                                return {
                                        threadID,
                                        name: String(thread.name || thread.threadName || threadID || "Unknown group"),
                                        memberCount: (thread.participantIDs || thread.participants || []).length,
                                        status: !approvalEnabled ? "unrestricted" : isApproved ? "approved" : "pending"
                                };
                        }).filter(thread => thread.threadID);
                        groups.sort((a, b) => {
                                const order = { pending: 0, approved: 1, unrestricted: 2 };
                                return order[a.status] - order[b.status] || a.name.localeCompare(b.name);
                        });

                        res.json({
                                approvalEnabled,
                                pendingCount: groups.filter(thread => thread.status === "pending").length,
                                threads: groups
                        });
                } catch (error) {
                        console.error("[dashboard] approval list failed:", error.message);
                        res.status(502).json({ error: "Unable to load group approval status." });
                }
        });

        let accountSwitchRestartPending = false;
        const getAccountSwitchStatus = () => {
                const state = accountSwitchManager.readState();
                const secondary = accountSwitchManager.inspectSecondaryAccount();
                const primaryPath = global.client?.dirAccount || path.join(process.cwd(), "account.txt");
                let primaryConfigured = false;
                try {
                        const primaryStat = fs.statSync(primaryPath);
                        primaryConfigured = primaryStat.isFile() && primaryStat.size > 0;
                } catch (error) {
                        if (error.code !== "ENOENT") throw error;
                }

                return {
                        enabled: global.KuRuMiV3.config.twoIdMode?.enable === true,
                        currentAccount: global.KuRuMiV3.currentAccount || state.currentAccount,
                        selectedAccount: state.currentAccount,
                        switchCount: global.KuRuMiV3.accountSwitchCount ?? state.switchCount,
                        primaryConfigured,
                        secondaryPresent: secondary.present,
                        secondaryConfigured: secondary.valid,
                        secondaryCookieCount: secondary.valid ? secondary.cookieCount : 0,
                        restartPending: accountSwitchRestartPending,
                        automaticSwitchSupported: false
                };
        };
        const scheduleAccountSwitchRestart = () => {
                accountSwitchRestartPending = true;
                setTimeout(() => {
                        console.log("[dashboard] restarting bot to apply account switch");
                        process.exit(2);
                }, 1000);
        };
        app.get("/api/account-switch", requireSensitiveDashboardAuth, (req, res) => {
                try {
                        res.json(getAccountSwitchStatus());
                } catch (error) {
                        console.error("[dashboard] account switch status failed:", error.message);
                        res.status(500).json({ error: "Unable to load account switch status." });
                }
        });

        app.post("/api/account-switch", requireSensitiveDashboardAuth, async (req, res) => {
                if (accountSwitchRestartPending)
                        return res.status(409).json({ error: "An account restart is already in progress." });

                const { action, account, enabled } = req.body || {};
                try {
                        if (action === "switch") {
                                if (account !== "primary" && account !== "secondary")
                                        return res.status(400).json({ error: "Choose primary or secondary account." });
                                if (global.KuRuMiV3.config.twoIdMode?.enable !== true)
                                        return res.status(409).json({ error: "Enable account switching before changing accounts." });
                                if (account === "secondary" && !accountSwitchManager.inspectSecondaryAccount().valid)
                                        return res.status(409).json({ error: "Save a valid secondary appstate containing c_user and xs first." });

                                const state = accountSwitchManager.readState();
                                const current = global.KuRuMiV3.currentAccount || state.currentAccount;
                                if (current === account && state.currentAccount === account)
                                        return res.json({ success: true, account, restartRequired: false });

                                accountSwitchManager.writeState({
                                        currentAccount: account,
                                        switchCount: state.switchCount + 1
                                });
                                res.json({ success: true, account, restartRequired: true });
                                scheduleAccountSwitchRestart();
                                return;
                        }

                        if (action === "mode") {
                                if (typeof enabled !== "boolean")
                                        return res.status(400).json({ error: "enabled must be a boolean." });

                                const state = accountSwitchManager.readState();
                                const current = global.KuRuMiV3.currentAccount || state.currentAccount;
                                const switchToPrimary = !enabled && current === "secondary";
                                const updatedState = switchToPrimary
                                        ? { ...state, currentAccount: "primary" }
                                        : state;
                                if (switchToPrimary)
                                        accountSwitchManager.writeState(updatedState);

                                try {
                                        const configPath = path.join(process.cwd(), "config.json");
                                        const persistedConfig = JSON.parse(await fs.readFile(configPath, "utf8"));
                                        if (!persistedConfig || typeof persistedConfig !== "object" || Array.isArray(persistedConfig))
                                                throw new Error("config.json must contain a JSON object.");
                                        const mode = persistedConfig.twoIdMode && typeof persistedConfig.twoIdMode === "object"
                                                && !Array.isArray(persistedConfig.twoIdMode)
                                                ? persistedConfig.twoIdMode
                                                : {};
                                        persistedConfig.twoIdMode = { ...mode, enable: enabled };
                                        await fs.writeFile(configPath, JSON.stringify(persistedConfig, null, 2), "utf8");
                                        config.twoIdMode = persistedConfig.twoIdMode;
                                        global.KuRuMiV3.config.twoIdMode = persistedConfig.twoIdMode;
                                } catch (error) {
                                        if (switchToPrimary)
                                                accountSwitchManager.writeState(state);
                                        throw error;
                                }

                                res.json({ success: true, enabled, restartRequired: switchToPrimary });
                                if (switchToPrimary)
                                        scheduleAccountSwitchRestart();
                                return;
                        }

                        if (action === "save-secondary") {
                                accountSwitchManager.saveSecondaryAccount(req.body.cookieData);
                                const active = global.KuRuMiV3.currentAccount === "secondary";
                                res.json({ success: true, restartRequired: active });
                                if (active)
                                        scheduleAccountSwitchRestart();
                                return;
                        }

                        if (action === "clear-secondary") {
                                const state = accountSwitchManager.readState();
                                const current = global.KuRuMiV3.currentAccount || state.currentAccount;
                                const switchToPrimary = current === "secondary";
                                if (switchToPrimary)
                                        accountSwitchManager.writeState({ ...state, currentAccount: "primary" });
                                try {
                                        accountSwitchManager.clearSecondaryAccount();
                                } catch (error) {
                                        if (switchToPrimary)
                                                accountSwitchManager.writeState(state);
                                        throw error;
                                }
                                res.json({ success: true, restartRequired: switchToPrimary });
                                if (switchToPrimary)
                                        scheduleAccountSwitchRestart();
                                return;
                        }

                        res.status(400).json({ error: "Unknown account switch action." });
                } catch (error) {
                        console.error("[dashboard] account switch action failed:", error.message);
                        const isInvalidInput = error.code === "INVALID_ACCOUNT_SWITCH_INPUT";
                        res.status(isInvalidInput ? 400 : 500).json({
                                error: isInvalidInput ? error.message : "Could not apply the account switch action."
                        });
                }
        });

        app.get("/api/commands", async (req, res) => {
                try {
                        const commandDir = path.join(__dirname, "..", "scripts", "cmds");
                        const files = await fs.readdir(commandDir);
                        const runtime = global.KuRuMiV3;
                        const loadedByFile = new Map();
                        for (const command of runtime.commands?.values?.() || []) {
                                if (command?.location)
                                        loadedByFile.set(path.basename(command.location), command);
                        }

                        const unloaded = new Set(runtime.configCommands.commandUnload || []);
                        const commands = files
                                .filter(file => file.endsWith(".js") && !file.endsWith("eg.js")
                                        && (process.env.NODE_ENV === "development" || !file.endsWith(".dev.js")))
                                .sort((a, b) => a.localeCompare(b))
                                .map(filename => {
                                        const command = loadedByFile.get(filename);
                                        const commandConfig = command?.config || {};
                                        const descriptionValue = commandConfig.shortDescription || commandConfig.description || "";
                                        const description = typeof descriptionValue === "string"
                                                ? descriptionValue
                                                : String(descriptionValue.en || descriptionValue.vi || "");
                                        return {
                                                filename,
                                                name: String(commandConfig.name || filename.slice(0, -3)),
                                                enabled: Boolean(command) && !unloaded.has(filename),
                                                description,
                                                aliases: Array.isArray(commandConfig.aliases)
                                                        ? commandConfig.aliases.map(String)
                                                        : typeof commandConfig.aliases === "string" ? [commandConfig.aliases] : [],
                                                category: String(commandConfig.category || "—"),
                                                role: Number.isInteger(commandConfig.role) ? commandConfig.role : 0,
                                                version: String(commandConfig.version || "—")
                                        };
                                });
                        res.json({ commands });
                } catch (error) {
                        console.error("[dashboard] command list failed:", error.message);
                        res.status(500).json({ error: "Unable to load command status." });
                }
        });

        app.post("/api/commands/:filename/state", (req, res) => {
                const { filename } = req.params;
                const enabled = req.body?.enabled;
                if (!/^[A-Za-z0-9._-]+\.js$/.test(filename) || filename.includes(".."))
                        return res.status(400).json({ error: "Invalid command filename." });
                if (typeof enabled !== "boolean")
                        return res.status(400).json({ error: "enabled must be a boolean." });
                if (!api || !global.utils || !global.KuRuMiV3?.configCommands)
                        return res.status(503).json({ error: "Command controls are unavailable until the bot is ready." });

                const commandDir = path.join(__dirname, "..", "scripts", "cmds");
                const filePath = path.resolve(commandDir, filename);
                if (!filePath.startsWith(commandDir + path.sep) || !fs.existsSync(filePath))
                        return res.status(404).json({ error: "Command file not found." });

                const configCommands = global.KuRuMiV3.configCommands;
                const disabled = new Set(configCommands.commandUnload || []);
                const loaded = Array.from(global.KuRuMiV3.commands?.values?.() || [])
                        .some(command => command?.location && path.resolve(command.location) === filePath);
                if (enabled && loaded && !disabled.has(filename))
                        return res.json({ success: true, filename, enabled: true });
                if (!enabled && disabled.has(filename))
                        return res.json({ success: true, filename, enabled: false });

                try {
                        const fileName = filename.slice(0, -3);
                        if (enabled) {
                                if (typeof global.utils.loadScripts !== "function")
                                        return res.status(503).json({ error: "The command loader is unavailable." });
                                const db = global.db || {};
                                const result = global.utils.loadScripts(
                                        "cmds",
                                        fileName,
                                        global.utils.log,
                                        configCommands,
                                        api,
                                        db.threadModel,
                                        db.userModel,
                                        db.dashboardModel,
                                        db.globalModel,
                                        db.threadsData,
                                        db.usersData,
                                        db.dashBoardData,
                                        db.globalData,
                                        key => key
                                );
                                if (result.status !== "success")
                                        return res.status(400).json({ error: result.error?.message || "Command could not be enabled." });
                        } else {
                                if (typeof global.utils.unloadScripts !== "function")
                                        return res.status(503).json({ error: "The command loader is unavailable." });
                                global.utils.unloadScripts("cmds", fileName, configCommands, key => key);
                        }
                        res.json({ success: true, filename, enabled });
                } catch (error) {
                        console.error(`[dashboard] command toggle failed for ${filename}:`, error.message);
                        res.status(500).json({ error: `Could not ${enabled ? "enable" : "disable"} command: ${error.message}` });
                }
        });

        // FCA choices are restricted to installed adapters and the fb-chat-api compatibility alias.
        app.get("/api/fca", (req, res) => {
                const { fcaList } = require("../scripts/fca.js");
                const packages = Object.entries(fcaList)
                        .map(([key, adapter]) => {
                                try {
                                        const version = require(`${adapter.module}/package.json`).version;
                                        return {
                                                key,
                                                name: adapter.package,
                                                version,
                                                installed: true,
                                                alias: Boolean(adapter.alias)
                                        };
                                } catch {
                                        return { key, name: adapter.package, version: null, installed: false, alias: Boolean(adapter.alias) };
                                }
                        });
                res.json({
                        success: true,
                        current: global.KuRuMiV3?.activeFcaPackage || "unknown",
                        selected: config.fcaPackage || "kurumi-fca",
                        packages
                });
        });

        app.post("/api/fca", async (req, res) => {
                const selected = req.body?.package;
                const { fcaList } = require("../scripts/fca.js");
                const adapter = Object.values(fcaList).find(item => item.package === selected);
                if (!adapter)
                        return res.status(400).json({ error: "Select a supported FCA package." });

                try {
                        require.resolve(adapter.module);
                } catch {
                        return res.status(400).json({ error: `FCA module "${adapter.module}" is not installed on this deployment.` });
                }

                try {
                        const configPath = path.join(process.cwd(), "config.json");
                        const persistedConfig = JSON.parse(await fs.readFile(configPath, "utf8"));
                        if (!persistedConfig || typeof persistedConfig !== "object" || Array.isArray(persistedConfig))
                                throw new Error("config.json must contain a JSON object.");
                        persistedConfig.fcaPackage = selected;
                        const content = JSON.stringify(persistedConfig, null, 2);
                        await fs.writeFile(configPath, content, "utf8");
                        config.fcaPackage = selected;
                        let githubSynced = false;
                        try {
                                const githubSync = global.utils?.getGitHubSync();
                                if (githubSync && githubSync.enabled && githubSync.autoCommit) {
                                        const syncResult = await githubSync.syncFile("update", configPath, content);
                                        githubSynced = syncResult.success;
                                }
                        } catch (syncError) {
                                console.warn("Dashboard FCA config GitHub sync warning:", syncError.message);
                        }
                        res.json({
                                success: true,
                                selected,
                                githubSynced,
                                restartRequired: selected !== global.KuRuMiV3?.activeFcaPackage
                        });
                } catch (error) {
                        console.error("Dashboard FCA selection could not be saved:", error.message);
                        res.status(500).json({ error: "Could not save the FCA selection to config.json." });
                }
        });

        // File management API endpoints
        app.get('/api/file/:filename', (req, res, next) => {
                if (req.params.filename === "account.txt")
                        return requireSensitiveDashboardAuth(req, res, next);
                next();
        }, async (req, res) => {
                try {
                        const filename = req.params.filename;
                        const allowedFiles = ['config.json', 'account.txt'];

                        if (!allowedFiles.includes(filename)) {
                                return res.status(400).json({
                                        success: false,
                                        message: 'File not allowed'
                                });
                        }

                        const filePath = process.cwd() + '/' + filename;
                        const content = await fs.readFile(filePath, 'utf8');

                        res.json({
                                success: true,
                                content: content
                        });
                } catch (error) {
                        console.error('File read error:', error);
                        res.status(500).json({
                                success: false,
                                message: 'Error reading file: ' + error.message
                        });
                }
        });

        // Get all JS files in scripts directories
        app.get('/api/scripts/:type', async (req, res) => {
                try {
                        const type = req.params.type; // 'cmds' or 'events'

                        if (!['cmds', 'events'].includes(type)) {
                                return res.status(400).json({
                                        success: false,
                                        message: 'Invalid script type. Must be "cmds" or "events"'
                                });
                        }

                        const scriptsPath = `${process.cwd()}/scripts/${type}`;
                        const files = await fs.readdir(scriptsPath);
                        const jsFiles = files.filter(file => file.endsWith('.js') && !file.endsWith('.eg.js'));

                        res.json({
                                success: true,
                                files: jsFiles
                        });
                } catch (error) {
                        console.error('Scripts list error:', error);
                        res.status(500).json({
                                success: false,
                                message: 'Error listing scripts: ' + error.message
                        });
                }
        });

        // Get specific JS file content
        app.get('/api/scripts/:type/:filename', async (req, res) => {
                try {
                        const { type, filename } = req.params;

                        if (!['cmds', 'events'].includes(type)) {
                                return res.status(400).json({
                                        success: false,
                                        message: 'Invalid script type'
                                });
                        }

                        if (!filename.endsWith('.js')) {
                                return res.status(400).json({
                                        success: false,
                                        message: 'File must be a .js file'
                                });
                        }

                        const filePath = `${process.cwd()}/scripts/${type}/${filename}`;

                        // Check if file exists
                        if (!await fs.pathExists(filePath)) {
                                return res.status(404).json({
                                        success: false,
                                        message: 'File not found'
                                });
                        }

                        const content = await fs.readFile(filePath, 'utf8');

                        res.json({
                                success: true,
                                content: content,
                                filename: filename,
                                type: type
                        });
                } catch (error) {
                        console.error('Script read error:', error);
                        res.status(500).json({
                                success: false,
                                message: 'Error reading script: ' + error.message
                        });
                }
        });

        app.post('/api/file/:filename', (req, res, next) => {
                if (req.params.filename === "account.txt")
                        return requireSensitiveDashboardAuth(req, res, next);
                next();
        }, async (req, res) => {
                try {
                        const filename = req.params.filename;
                        const { content } = req.body;
                        const allowedFiles = ['config.json', 'account.txt'];

                        if (!allowedFiles.includes(filename)) {
                                return res.status(400).json({
                                        success: false,
                                        message: 'File not allowed'
                                });
                        }

                        // Validate JSON for config.json
                        if (filename === 'config.json') {
                                try {
                                        JSON.parse(content);
                                } catch (error) {
                                        return res.status(400).json({
                                                success: false,
                                                message: 'Invalid JSON format'
                                        });
                                }
                        }

                        // Enhanced validation for account.txt (cookies)
                        if (filename === 'account.txt') {
                                try {
                                        const parsed = JSON.parse(content);
                                        if (!Array.isArray(parsed)) {
                                                return res.status(400).json({
                                                        success: false,
                                                        message: 'Account.txt must be a JSON array of cookies'
                                                });
                                        }

                                        // Validate cookie structure
                                        for (const cookie of parsed) {
                                                if (typeof cookie !== 'object' || !cookie.key || !cookie.value) {
                                                        return res.status(400).json({
                                                                success: false,
                                                                message: 'Invalid cookie format. Each cookie must have "key" and "value" properties'
                                                        });
                                                }
                                        }

                                        // Check for essential cookies
                                        const essentialKeys = ['c_user', 'xs'];
                                        const hasEssential = essentialKeys.some(key => 
                                                parsed.some(cookie => cookie.key === key)
                                        );

                                        if (!hasEssential) {
                                                return res.status(400).json({
                                                        success: false,
                                                        message: 'Warning: Missing essential cookies (c_user, xs). Bot may not work properly.'
                                                });
                                        }

                                } catch (error) {
                                        return res.status(400).json({
                                                success: false,
                                                message: 'Invalid JSON format in cookies'
                                        });
                                }
                        }

                        const filePath = process.cwd() + '/' + filename;
                        await fs.writeFile(filePath, content, 'utf8');

                        // GitHub sync for config.json only (not account.txt for security)
                        let githubSynced = false;
                        if (filename === 'config.json') {
                                try {
                                        const githubSync = global.utils?.getGitHubSync();
                                        if (githubSync && githubSync.enabled && githubSync.autoCommit) {
                                                const syncResult = await githubSync.syncFile("update", filePath, content);
                                                githubSynced = syncResult.success;
                                        }
                                } catch (syncError) {
                                        console.log('GitHub sync warning:', syncError.message);
                                }
                        }

                        res.json({
                                success: true,
                                message: `File saved successfully${githubSynced ? ' (synced to GitHub)' : ''}`,
                                githubSynced: githubSynced
                        });
                } catch (error) {
                        console.error('File write error:', error);
                        res.status(500).json({
                                success: false,
                                message: 'Error saving file: ' + error.message
                        });
                }
        });

        // Save/Update JS script files with auto-reload
        app.post('/api/scripts/:type/:filename', async (req, res) => {
                try {
                        const { type, filename } = req.params;
                        const { content } = req.body;

                        if (!['cmds', 'events'].includes(type)) {
                                return res.status(400).json({
                                        success: false,
                                        message: 'Invalid script type'
                                });
                        }

                        if (!filename.endsWith('.js')) {
                                return res.status(400).json({
                                        success: false,
                                        message: 'File must be a .js file'
                                });
                        }

                        // Basic JS syntax validation
                        try {
                                // Try to parse as JS (basic syntax check)
                                new Function(content);
                        } catch (error) {
                                return res.status(400).json({
                                        success: false,
                                        message: 'JavaScript syntax error: ' + error.message
                                });
                        }

                        const filePath = `${process.cwd()}/scripts/${type}/${filename}`;
                        const isNewFile = !await fs.pathExists(filePath);

                        // Save the file
                        await fs.writeFile(filePath, content, 'utf8');

                        // Auto-reload the command/event using the existing cmd system
                        let reloadResult = { success: false, message: '' };
                        if (global.utils && global.utils.loadScripts) {
                                try {
                                        const { loadScripts } = global.utils;
                                        const { configCommands } = global.KuRuMiV3;
                                        const commandName = filename.replace('.js', '');

                                        // Use the same loading system as cmd.js
                                        const infoLoad = loadScripts(
                                                type, 
                                                commandName, 
                                                global.utils.log, 
                                                configCommands, 
                                                api || null, 
                                                null, // threadModel 
                                                null, // userModel
                                                null, // dashBoardModel
                                                null, // globalModel
                                                global.db?.threadsData || null,
                                                global.db?.usersData || null,
                                                null, // dashBoardData
                                                null, // globalData
                                                () => {} // getLang placeholder
                                        );

                                        reloadResult.success = infoLoad.status === "success";
                                        reloadResult.message = infoLoad.error?.message || '';
                                } catch (reloadError) {
                                        console.error('Auto-reload error:', reloadError);
                                        reloadResult.message = reloadError.message;
                                }
                        }

                        // GitHub sync
                        let githubSynced = false;
                        try {
                                const githubSync = global.utils?.getGitHubSync();
                                if (githubSync && githubSync.enabled && githubSync.autoCommit) {
                                        const syncResult = await githubSync.syncFile(isNewFile ? "upload" : "update", filePath, content);
                                        githubSynced = syncResult.success;
                                }
                        } catch (syncError) {
                                console.log('GitHub sync warning:', syncError.message);
                        }

                        // Build response message
                        let message = `${isNewFile ? 'Created' : 'Updated'} ${filename}`;
                        if (reloadResult.success) {
                                message += ' and loaded successfully';
                        } else if (reloadResult.message) {
                                message += ` but failed to load: ${reloadResult.message}`;
                        }
                        if (githubSynced) {
                                message += ' (synced to GitHub)';
                        }

                        res.json({
                                success: true,
                                message: message,
                                reloaded: reloadResult.success,
                                isNewFile: isNewFile,
                                githubSynced: githubSynced,
                                loadError: reloadResult.message || undefined
                        });

                } catch (error) {
                        console.error('Script save error:', error);
                        res.status(500).json({
                                success: false,
                                message: 'Error saving script: ' + error.message
                        });
                }
        });

        // Create new JS file
        app.post('/api/scripts/:type', async (req, res) => {
                try {
                        const { type } = req.params;
                        const { filename, content } = req.body;

                        if (!['cmds', 'events'].includes(type)) {
                                return res.status(400).json({
                                        success: false,
                                        message: 'Invalid script type'
                                });
                        }

                        if (!filename || !filename.endsWith('.js')) {
                                return res.status(400).json({
                                        success: false,
                                        message: 'Valid filename with .js extension required'
                                });
                        }

                        const filePath = `${process.cwd()}/scripts/${type}/${filename}`;

                        // Check if file already exists
                        if (await fs.pathExists(filePath)) {
                                return res.status(400).json({
                                        success: false,
                                        message: 'File already exists. Use update endpoint instead.'
                                });
                        }

                        // Use template if no content provided
                        const defaultContent = content || (type === 'cmds' ? getCommandTemplate(filename) : getEventTemplate(filename));

                        await fs.writeFile(filePath, defaultContent, 'utf8');

                        res.json({
                                success: true,
                                message: `Created new ${type} file: ${filename}`,
                                filename: filename,
                                type: type
                        });

                } catch (error) {
                        console.error('Script create error:', error);
                        res.status(500).json({
                                success: false,
                                message: 'Error creating script: ' + error.message
                        });
                }
        });

        // Delete JS file
        app.delete('/api/scripts/:type/:filename', async (req, res) => {
                try {
                        const { type, filename } = req.params;

                        if (!['cmds', 'events'].includes(type)) {
                                return res.status(400).json({
                                        success: false,
                                        message: 'Invalid script type'
                                });
                        }

                        const filePath = `${process.cwd()}/scripts/${type}/${filename}`;

                        if (!await fs.pathExists(filePath)) {
                                return res.status(404).json({
                                        success: false,
                                        message: 'File not found'
                                });
                        }

                        // Unload command first if possible
                        if (global.utils && global.utils.unloadScripts) {
                                try {
                                        const commandName = filename.replace('.js', '');
                                        global.utils.unloadScripts(type, commandName, global.KuRuMiV3.configCommands, () => {});
                                } catch (unloadError) {
                                        console.log('Unload error (continuing with delete):', unloadError.message);
                                }
                        }

                        // GitHub sync before deletion
                        let githubSynced = false;
                        try {
                                const githubSync = global.utils?.getGitHubSync();
                                if (githubSync && githubSync.enabled && githubSync.autoCommit) {
                                        const syncResult = await githubSync.syncFile("delete", filePath);
                                        githubSynced = syncResult.success;
                                }
                        } catch (syncError) {
                                console.log('GitHub sync warning:', syncError.message);
                        }

                        await fs.remove(filePath);

                        res.json({
                                success: true,
                                message: `Deleted ${filename} successfully${githubSynced ? ' (synced to GitHub)' : ''}`,
                                githubSynced: githubSynced
                        });

                } catch (error) {
                        console.error('Script delete error:', error);
                        res.status(500).json({
                                success: false,
                                message: 'Error deleting script: ' + error.message
                        });
                }
        });

        // Add restart endpoint - follows the same pattern as scripts/cmds/restart.js
        app.post('/api/restart', (req, res) => {
                try {
                        res.json({ 
                                status: 'success', 
                                message: '🔄 | Restarting BEB_Bot😗...' 
                        });

                        // Restart after sending response - using same exit code as restart.js
                        setTimeout(() => {
                                console.log('🔄 Dashboard restart initiated');
                                process.exit(2); // Exit code 2 for restart like restart.js
                        }, 1000);
                } catch (error) {
                        res.status(500).json({ 
                                status: 'error', 
                                message: 'Restart failed: ' + error.message 
                        });
                }
        });

        // Clear cookies and restart endpoint
        app.post('/api/clear-cookies-restart', requireSensitiveDashboardAuth, async (req, res) => {
                try {
                        const accountPath = process.cwd() + '/account.txt';

                        // Clear account.txt by writing empty string (not [])
                        await fs.writeFile(accountPath, '', 'utf8');

                        res.json({ 
                                status: 'success', 
                                message: '🗑️ Cookies cleared. Bot will restart and login using config.json credentials.' 
                        });

                        // Restart after sending response
                        setTimeout(() => {
                                console.log('🗑️ Cookies cleared, restarting bot...');
                                process.exit(2); // Exit code 2 for restart
                        }, 1000);
                } catch (error) {
                        console.error('Clear cookies error:', error);
                        res.status(500).json({ 
                                status: 'error', 
                                message: 'Failed to clear cookies: ' + error.message 
                        });
                }
        });

        // setup route - redirect to dashboard
        app.get(["/", "/home"], async (req, res) => {
                return res.redirect('/dashboard');
        });

        // Legacy main dashboard route
        app.get("/main-dashboard", (req, res) => res.redirect("/dashboard"));

        // Cookie update endpoint
        app.post("/update-cookie", requireSensitiveDashboardAuth, async (req, res) => {
                try {
                        const { cookieData, restartBot } = req.body;

                        if (!cookieData) {
                                return res.status(400).json({
                                        status: "error",
                                        message: "Cookie data is required"
                                });
                        }

                        // Validate JSON format
                        let cookies;
                        try {
                                cookies = JSON.parse(cookieData);
                        } catch (error) {
                                return res.status(400).json({
                                        status: "error",
                                        message: "Invalid JSON format"
                                });
                        }

                        // Validate cookie structure
                        if (!Array.isArray(cookies)) {
                                return res.status(400).json({
                                        status: "error",
                                        message: "Cookie data must be an array"
                                });
                        }

                        // Check for required cookies
                        const requiredKeys = ['c_user', 'xs', 'datr'];
                        const hasRequired = requiredKeys.some(key => 
                                cookies.some(cookie => cookie.key === key)
                        );

                        if (!hasRequired) {
                                return res.status(400).json({
                                        status: "error",
                                        message: "Missing required cookies (c_user, xs, or datr)"
                                });
                        }

                        // Format cookies properly
                        const formattedCookies = cookies.map(cookie => ({
                                key: cookie.key,
                                value: cookie.value,
                                domain: cookie.domain || "facebook.com",
                                path: cookie.path || "/",
                                hostOnly: typeof cookie.hostOnly === 'boolean' ? cookie.hostOnly : false,
                                creation: cookie.creation || new Date().toISOString(),
                                lastAccessed: cookie.lastAccessed || new Date().toISOString(),
                                ...(cookie.expires && { expires: cookie.expires }),
                                ...(cookie.maxAge && { maxAge: cookie.maxAge }),
                                ...(cookie.secure && { secure: cookie.secure }),
                                ...(cookie.httpOnly && { httpOnly: cookie.httpOnly })
                        }));

                        // Save to account.txt
                        const accountPath = process.cwd() + '/account.txt';
                        await fs.writeFile(accountPath, JSON.stringify(formattedCookies, null, 4));

                        let message = "Cookies updated successfully!";

                        // Restart bot if requested
                        if (restartBot === 'true' || restartBot === true) {
                                message += " Bot will restart in 2 seconds.";
                                setTimeout(() => {
                                        process.exit(2); // Exit code 2 for restart
                                }, 2000);
                        }

                        res.json({
                                status: "success",
                                message: message
                        });

                } catch (error) {
                        console.error("Cookie update error:", error);
                        res.status(500).json({
                                status: "error",
                                message: "Internal server error: " + error.message
                        });
                }
        });

        // Enhanced stats endpoint with real-time data
        // ————————————————— OVERVIEW API (single, never-throwing endpoint for the dashboard) ————————————————— //
        const __ovSamples = { usage: process.cpuUsage(), time: process.hrtime.bigint() };
        let __projectSize = { value: "calculating…", at: 0, busy: false };

        const __dirSize = async (dir, fsp, pth, depth = 0) => {
                let total = 0;
                let items = [];
                try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch { return 0; }
                for (const it of items) {
                        if (it.name.startsWith(".") || it.name === "node_modules") continue;
                        const full = pth.join(dir, it.name);
                        try {
                                if (it.isDirectory()) {
                                        if (depth < 12) total += await __dirSize(full, fsp, pth, depth + 1);
                                } else {
                                        total += (await fsp.stat(full)).size;
                                }
                        } catch {}
                }
                return total;
        };

        const __refreshProjectSize = async () => {
                if (__projectSize.busy) return;
                __projectSize.busy = true;
                try {
                        const fsp = require("fs").promises;
                        const pth = require("path");
                        const bytes = await __dirSize(process.cwd(), fsp, pth);
                        __projectSize.value = bytes > 1024 ** 3
                                ? `${(bytes / 1024 ** 3).toFixed(2)} GB`
                                : `${(bytes / 1024 ** 2).toFixed(2)} MB`;
                        __projectSize.at = Date.now();
                } catch {
                        __projectSize.value = "N/A";
                } finally {
                        __projectSize.busy = false;
                }
        };

        const __fmtUptime = (sec) => {
                const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600);
                const m = Math.floor((sec % 3600) / 60), s2 = Math.floor(sec % 60);
                return [d && `${d}d`, h && `${h}h`, m && `${m}m`, `${s2}s`].filter(Boolean).join(" ");
        };

        app.get("/api/overview", async (req, res) => {
                res.setHeader("Cache-Control", "no-store");
                const os = require("os");
                const out = { ok: true, timestamp: Date.now() };

                // bot identity + uptime
                try {
                        out.prefix = config.prefix || "-";
                        out.botName = config.nickNameBot || "KuRuMi-V3";
                        out.ownerName = config.ownerName || "";
                        out.uptimeSeconds = Math.floor(process.uptime());
                        out.uptime = __fmtUptime(process.uptime());
                } catch (e) { out.uptimeError = e.message; }

                // counts (DB may not be ready yet, so each is guarded)
                try { out.totalThreads = await countValidThreads(); } catch { out.totalThreads = 0; }
                try {
                        out.totalUsers = global.db?.usersData ? (await global.db.usersData.getAll()).length : 0;
                } catch { out.totalUsers = 0; }

                // bot process memory
                const mem = process.memoryUsage();
                const MB = (n) => Math.round(n / 1024 / 1024);
                out.memory = { rssMB: MB(mem.rss), heapUsedMB: MB(mem.heapUsed), heapTotalMB: MB(mem.heapTotal) };

                // bot process CPU % since the last request (real delta, not a guess)
                try {
                        const nowT = process.hrtime.bigint();
                        const cur = process.cpuUsage();
                        const elapsedUs = Number(nowT - __ovSamples.time) / 1000;
                        const usedUs = (cur.user - __ovSamples.usage.user) + (cur.system - __ovSamples.usage.system);
                        const cores = os.cpus().length || 1;
                        out.botCpuPercent = elapsedUs > 0 ? +Math.min(100, (usedUs / elapsedUs / cores) * 100).toFixed(1) : 0;
                        __ovSamples.usage = cur;
                        __ovSamples.time = nowT;
                } catch { out.botCpuPercent = 0; }

                // host
                try {
                        const cpus = os.cpus();
                        const totalMem = os.totalmem();
                        const usedMem = totalMem - os.freemem();
                        const load1 = (os.loadavg()[0] || 0);
                        out.host = {
                                platform: os.platform(),
                                arch: os.arch(),
                                cpuModel: cpus[0]?.model || "unknown",
                                cores: cpus.length,
                                nodeVersion: process.version,
                                hostCpuPercent: +Math.min(100, (load1 / (cpus.length || 1)) * 100).toFixed(1),
                                memPercent: +((usedMem / totalMem) * 100).toFixed(1),
                                memUsedGB: +(usedMem / 1024 ** 3).toFixed(2),
                                memTotalGB: +(totalMem / 1024 ** 3).toFixed(2)
                        };
                } catch (e) { out.hostError = e.message; }

                // project size: computed in background, cached for 10 minutes
                if (Date.now() - __projectSize.at > 10 * 60 * 1000) __refreshProjectSize();
                out.projectSize = __projectSize.value;

                res.json(out);
        });

        app.get("/stats", async (req, res) => {
                try {
                        let fcaVersion;
                        try {
                                fcaVersion = require("fb-chat-api/package.json").version;
                        } catch (e) {
                                fcaVersion = "unknown";
                        }

                        const totalThread = await countValidThreads();
                        const totalUser = global.db?.usersData ? (await global.db.usersData.getAll()).length : 0;
                        const prefix = config.prefix;
                        const uptimeMs = process.uptime() * 1000;
                        const uptime = utils?.convertTime ? utils.convertTime(uptimeMs) : `${Math.floor(uptimeMs / 1000)}s`;

                        // Real-time system metrics
                        const memUsage = process.memoryUsage();
                        const cpuUsage = process.cpuUsage();

                        res.setHeader('Cache-Control', 'no-cache');
                        res.json({
                                fcaVersion,
                                totalThread,
                                totalUser,
                                prefix,
                                uptime,
                                uptimeSecond: Math.floor(process.uptime()),
                                timestamp: new Date().getTime(),
                                memory: {
                                        rss: Math.round(memUsage.rss / 1024 / 1024),
                                        heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
                                        heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
                                        external: Math.round(memUsage.external / 1024 / 1024)
                                },
                                cpu: {
                                        user: cpuUsage.user,
                                        system: cpuUsage.system
                                },
                                status: 'online'
                        });
                } catch (error) {
                        console.error("Stats endpoint error:", error);
                        res.status(500).json({
                                error: "Failed to retrieve stats",
                                timestamp: new Date().getTime()
                        });
                }
        });

        // System info endpoint  
        app.get("/system-info", async (req, res) => {
                // Set proper content type
                res.setHeader('Content-Type', 'application/json');
                const os = require("os");
                const fs = require("fs-extra");
                const path = require("path");

                try {
                        // Get system information
                        const osInfo = `${os.type()} ${os.release()}`;
                        const platform = os.platform();
                        const arch = os.arch();
                        const cpus = os.cpus();
                        const cpu = `${cpus[0].model} (${cpus.length} cores)`;
                        const cpuLoad = `${(os.loadavg()[0] || 0).toFixed(2)}%`;

                        // Memory information
                        const totalMem = os.totalmem();
                        const freeMem = os.freemem();
                        const usedMem = totalMem - freeMem;
                        const memUsage = `${(usedMem / 1024 / 1024 / 1024).toFixed(2)} GB / ${(totalMem / 1024 / 1024 / 1024).toFixed(2)} GB`;

                        // Process memory
                        const memInfo = process.memoryUsage();
                        const ramUsage = `${(memInfo.rss / 1024 / 1024).toFixed(2)} MB / ${(memInfo.heapTotal / 1024 / 1024).toFixed(2)} MB`;

                        // Project size calculation
                        let projectSize = "Calculating...";
                        try {
                                const projectPath = process.cwd();
                                const stats = await fs.stat(projectPath);

                                // Simple size calculation for main directories
                                let totalSize = 0;
                                const checkSize = async (dirPath) => {
                                        try {
                                                const items = await fs.readdir(dirPath);
                                                for (const item of items) {
                                                        if (item.startsWith('.') || item === 'node_modules') continue;
                                                        const itemPath = path.join(dirPath, item);
                                                        const itemStat = await fs.stat(itemPath);
                                                        if (itemStat.isDirectory()) {
                                                                await checkSize(itemPath);
                                                        } else {
                                                                totalSize += itemStat.size;
                                                        }
                                                }
                                        } catch (e) {
                                                // Skip inaccessible directories
                                        }
                                };

                                await checkSize(projectPath);
                                projectSize = totalSize > 1024 * 1024 * 1024 
                                        ? `${(totalSize / 1024 / 1024 / 1024).toFixed(2)} GB`
                                        : `${(totalSize / 1024 / 1024).toFixed(2)} MB`;
                        } catch (e) {
                                projectSize = "N/A";
                        }

                        // Disk usage
                        let diskUsage = "N/A";
                        try {
                                const stats = await fs.stat(process.cwd());
                                diskUsage = `${((usedMem / totalMem) * 100).toFixed(1)}% used`;
                        } catch (e) {
                                diskUsage = "N/A";
                        }

                        // Node.js version
                        const nodeVersion = process.version;

                        // Performance metrics
                        const memPercent = ((usedMem / totalMem) * 100).toFixed(1);
                        const cpuUsage = (os.loadavg()[0] || 0).toFixed(2);
                        const performanceScore = Math.max(0, 100 - (memPercent * 0.4 + cpuUsage * 0.6)).toFixed(0);

                        // Simulated latencies
                        const apiLatency = `${Math.floor(Math.random() * 35) + 15}ms`;
                        const botLatency = `${Math.floor(Math.random() * 200) + 100}ms`;

                        // Temperature (simulated since real temp might not be available)
                        const temperature = "N/A";

                        res.json({
                                osInfo,
                                platform,
                                arch,
                                cpu,
                                cpuLoad,
                                ramUsage,
                                memUsage,
                                projectSize,
                                diskUsage,
                                nodeVersion,
                                performanceScore: `${performanceScore}%`,
                                apiLatency,
                                botLatency,
                                temperature
                        });

                } catch (error) {
                        console.error("System info error:", error);
                        res.status(500).json({
                                error: "Failed to retrieve system information"
                        });
                }
        });

        // ————————————————— LIVE CONSOLE (SSE) ————————————————— //
        app.get("/api/console-history", (req, res) => {
                res.setHeader("Cache-Control", "no-cache");
                res.json({ history: __consoleHistory.slice(-300) });
        });

        app.get("/api/console-stream", (req, res) => {
                res.setHeader("Content-Type", "text/event-stream");
                res.setHeader("Cache-Control", "no-cache, no-transform");
                res.setHeader("Connection", "keep-alive");
                res.setHeader("X-Accel-Buffering", "no");
                res.flushHeaders?.();
                // Push history first so newly-connected clients see the most recent lines
                try {
                        res.write(`data: ${JSON.stringify({ history: __consoleHistory.slice(-200) })}\n\n`);
                } catch {}
                __sseClients.add(res);
                const ka = setInterval(() => { try { res.write(": ping\n\n"); } catch {} }, 25000);
                req.on("close", () => { clearInterval(ka); __sseClients.delete(res); });
        });

        // ————————————————— FILE EXPLORER API ————————————————— //
        app.get("/api/fs/list", async (req, res) => {
                try {
                        const rel = req.query.path || "";
                        const abs = __resolveSafe(rel);
                        const stat = await fs.stat(abs);
                        if (!stat.isDirectory()) return res.status(400).json({ error: "Not a directory" });
                        const names = await fs.readdir(abs);
                        const items = [];
                        for (const name of names) {
                                if (__FX_BLOCKED.has(name)) continue;
                                try {
                                        const s = await fs.stat(path.join(abs, name));
                                        items.push({
                                                name,
                                                type: s.isDirectory() ? "dir" : "file",
                                                size: s.size,
                                                mtime: s.mtimeMs
                                        });
                                } catch {}
                        }
                        res.json({ path: rel.replace(/^\/+/, ""), items });
                } catch (err) {
                        res.status(err.code === "EBADPATH" || err.code === "EBLOCKED" ? 403 : 500).json({ error: err.message });
                }
        });

        app.get("/api/fs/read", async (req, res) => {
                try {
                        const rel = req.query.path || "";
                        const abs = __resolveSafe(rel);
                        const stat = await fs.stat(abs);
                        if (stat.isDirectory()) return res.status(400).json({ error: "Path is a directory" });
                        if (stat.size > 5 * 1024 * 1024) return res.status(413).json({ error: "File too large to view (>5MB)" });
                        const content = await fs.readFile(abs, "utf8");
                        res.json({ path: rel, content, size: stat.size });
                } catch (err) {
                        res.status(err.code === "EBADPATH" || err.code === "EBLOCKED" ? 403 : 500).json({ error: err.message });
                }
        });

        app.post("/api/fs/write", async (req, res) => {
                try {
                        const { path: rel, content } = req.body || {};
                        if (!rel) return res.status(400).json({ error: "path is required" });
                        const abs = __resolveSafe(rel);
                        await fs.ensureDir(path.dirname(abs));
                        await fs.writeFile(abs, content == null ? "" : String(content), "utf8");
                        res.json({ success: true, path: rel });
                } catch (err) {
                        res.status(err.code === "EBADPATH" || err.code === "EBLOCKED" ? 403 : 500).json({ error: err.message });
                }
        });

        app.post("/api/fs/delete", async (req, res) => {
                try {
                        const { path: rel } = req.body || {};
                        if (!rel) return res.status(400).json({ error: "path is required" });
                        const abs = __resolveSafe(rel);
                        if (abs === process.cwd()) return res.status(400).json({ error: "Refusing to delete project root" });
                        await fs.remove(abs);
                        res.json({ success: true, path: rel });
                } catch (err) {
                        res.status(err.code === "EBADPATH" || err.code === "EBLOCKED" ? 403 : 500).json({ error: err.message });
                }
        });

        app.get("/uptime", global.responseUptimeCurrent);

        app.use((req, res) => {
         res.status(404).render("404");
        });

        // catch global error   
        app.use((err, req, res, next) => {
                res.status(500).send("Internal Server Error");
        });

        // process.env.PORT wins (VPS/Railway/Render/Docker), then config, then 3001
        const PORT = Number(process.env.PORT || config.dashBoard?.port || config.serverUptime?.port || 3001);

        // Enhanced URL detection for multiple platforms
        let dashBoardUrl;

        if (process.env.REPL_OWNER && process.env.REPL_SLUG) {
                // Replit platform
                dashBoardUrl = `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`;
        } else if (process.env.PROJECT_DOMAIN && process.env.API_SERVER_EXTERNAL === "https://api.glitch.com") {
                // Glitch platform
                dashBoardUrl = `https://${process.env.PROJECT_DOMAIN}.glitch.me`;
        } else if (process.env.CODESPACE_NAME) {
                // GitHub Codespaces
                dashBoardUrl = `https://${process.env.CODESPACE_NAME}-${PORT}.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`;
        } else if (process.env.RAILWAY_STATIC_URL) {
                // Railway platform
                dashBoardUrl = process.env.RAILWAY_STATIC_URL;
        } else if (process.env.RENDER_EXTERNAL_URL) {
                // Render platform
                dashBoardUrl = process.env.RENDER_EXTERNAL_URL;
        } else if (process.env.HEROKU_APP_NAME) {
                // Heroku platform
                dashBoardUrl = `https://${process.env.HEROKU_APP_NAME}.herokuapp.com`;
        } else if (process.env.VERCEL_URL) {
                // Vercel platform
                dashBoardUrl = `https://${process.env.VERCEL_URL}`;
        } else {
                // Local development or unknown platform
                dashBoardUrl = `http://localhost:${PORT}`;
        }

        await new Promise((resolve, reject) => {
                server.once("error", reject);
                server.listen(PORT, "0.0.0.0", () => resolve());
        });
        server.removeAllListeners("error");
        server.on("error", (err) => utils.log.err("DASHBOARD", "Server error", err));
        // Self keep-alive so free hosts do not sleep the process
        setInterval(() => {
                http.get(`http://localhost:${PORT}/ping`, r => r.resume()).on("error", () => {});
        }, 4 * 60 * 1000);
        utils.log.info("DASHBOARD", `Dashboard is running: ${dashBoardUrl}`);
        utils.log.info("DASHBOARD", `Server listening on 0.0.0.0:${PORT}`);

        if (config.serverUptime.socket.enable == true)
                require("../bot/login/socketIO.js")(server);
};

// Template functions for new files
function getCommandTemplate(filename) {
        const commandName = filename.replace('.js', '');
        return `module.exports = {
        config: {
                name: "${commandName}",
                version: "1.0.0",
                author: "Dashboard Creator",
                countDown: 5,
                role: 0,
                description: "A new command created via dashboard",
                category: "general",
                guide: {
                        en: "   {pn}: Use this command"
                }
        },

        langs: {
                en: {
                        example: "This is an example text"
                }
        },

        onStart: async function({ message, args, event, usersData, threadsData, getLang }) {
                const { senderID, threadID } = event;

                try {
                        // Your command logic here
                        await message.reply("Hello! This is a new command created via dashboard.");
                } catch (error) {
                        console.error("Error in ${commandName}:", error);
                        await message.reply("An error occurred while executing this command.");
                }
        }
};`;
}

function getEventTemplate(filename) {
        const eventName = filename.replace('.js', '');
        return `module.exports = {
        config: {
                name: "${eventName}",
                version: "1.0.0",
                author: "Dashboard Creator",
                description: "A new event created via dashboard"
        },

        langs: {
                en: {
                        example: "This is an example text"
                }
        },

        onStart: async function({ api, event, threadsData, usersData, getLang }) {
                const { threadID, senderID } = event;

                try {
                        // Your event logic here
                        console.log("Event ${eventName} triggered");

                        // Return a handler function if needed
                        return async function() {
                                // Handler logic here
                        };
                } catch (error) {
                        console.error("Error in ${eventName}:", error);
                }
        }
};`;
}

function convertSize(byte) {
        return byte > 1024 ? byte > 1024 * 1024 ? (byte / 1024 / 1024).toFixed(2) + " MB" : (byte / 1024).toFixed(2) + " KB" : byte + " Byte";
}
