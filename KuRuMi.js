/** * @author NiSaN *! The source code is written by NiSaN, please don't change the author's name everywhere. Thank you for using * English: *! Please do not change the below code, it is very important for the project. * It is my motivation to maintain and develop the project for free. *! If you change it, you will be banned forever * Thank you for using * */
process.on('unhandledRejection', error => console.log(error));
process.on('uncaughtException', error => console.log(error));

// ========= Log Buffer (last 300 lines) =========
const logBuffer = [];
const _origLog = console.log;
const _origErr = console.error;
function pushLog(args) {
    const line = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ').replace(/\x1B\[[0-9;]*m/g, '');
    if (line.trim()) logBuffer.push({ t: Date.now(), msg: line });
    if (logBuffer.length > 300) logBuffer.shift();
}
console.log = (...args) => { pushLog(args); _origLog(...args); };
console.error = (...args) => { pushLog(args); _origErr(...args); };

const axios = require("axios");
const fs = require("fs-extra");
const google = require("googleapis").google;
const nodemailer = require("nodemailer");
const express = require("express");
const app = express();
app.use(express.json());

const port = Number(process.env.PORT || process.env.KEEP_ALIVE_PORT || 8080);
const { execSync } = require('child_process');
const log = require('./logger/log.js');
const path = require("path");
process.env.BLUEBIRD_W_FORGOTTEN_RETURN = 0;

// ========= FIX 1: APPSTATE ENV থেকে Load করো =========
if (process.env.APPSTATE) {
    try {
        fs.writeFileSync('./account.txt', process.env.APPSTATE);
        log.info("APPSTATE", "Loaded appstate from ENV");
    } catch (e) {
        log.error("APPSTATE", "Failed to write account.txt from ENV");
    }
}
// ========= FIX 1 END =========

function validJSON(pathDir) {
    if (!fs.existsSync(pathDir)) throw new Error(`File "${pathDir}" not found`);
    try {
        JSON.parse(fs.readFileSync(pathDir, "utf-8"));
        return true;
    } catch (err) {
        throw new Error(err.message);
    }
}

const dirConfig = path.normalize(`${__dirname}/config.json`);
const dirConfigCommands = path.normalize(`${__dirname}/configCommands.json`);
const dirAccount = path.normalize(`${__dirname}/account.txt`);

for (const pathDir of [dirConfig, dirConfigCommands]) {
    try {
        validJSON(pathDir);
    } catch (err) {
        log.error("CONFIG", `Invalid JSON file "${pathDir.replace(__dirname, "")}":\n${err.message.split("\n").map(line => ` ${line}`).join("\n")}\nPlease fix it and restart bot`);
        process.exit(2);
    }
}

const config = require(dirConfig);
if (config.whiteListMode?.whiteListIds && Array.isArray(config.whiteListMode.whiteListIds)) config.whiteListMode.whiteListIds = config.whiteListMode.whiteListIds.map(id => id.toString());
const configCommands = require(dirConfigCommands);

global.KuRuMiV3 = {
    startTime: Date.now() - process.uptime() * 1000,
    commands: new Map(),
    eventCommands: new Map(),
    commandFilesPath: [],
    eventCommandsFilesPath: [],
    aliases: new Map(),
    onFirstChat: [],
    onEvent: [],
    onReply: new Map(),
    onReaction: new Map(),
    onAnyEvent: [],
    config,
    configCommands,
    envCommands: {},
    envEvents: {},
    envGlobal: {},
    reLoginBot: function () { },
    Listening: null,
    oldListening: [],
    callbackListenTime: {},
    storage5Message: [],
    fcaApi: null,
    botID: null
};

global.db = {
    allThreadData: [],
    allUserData: [],
    allDashBoardData: [],
    allGlobalData: [],
    threadModel: null,
    userModel: null,
    dashboardModel: null,
    globalModel: null,
    threadsData: null,
    usersData: null,
    dashBoardData: null,
    globalData: null,
    receivedTheFirstMessage: {}
};

global.client = {
    dirConfig,
    dirConfigCommands,
    dirAccount,
    countDown: {},
    cache: {},
    database: {
        creatingThreadData: [],
        creatingUserData: [],
        creatingDashBoardData: [],
        creatingGlobalData: []
    },
    commandBanned: configCommands.commandBanned
};

// ========= ENV VAR OVERRIDES (login creds, DB uri, OAuth secrets, dashboard password, github token) ========= //
// Priority: environment variable > config.json. This lets you keep config.json free of plaintext
// secrets (important once githubIntegration auto-syncs config.json to GitHub) while still working
// for anyone who hasn't set env vars yet. See func/envConfig.js for the full variable list.
const { applyEnvOverrides } = require("./func/envConfig.js");
const envOverridesApplied = applyEnvOverrides(config);
if (envOverridesApplied.length)
    console.log(`[ENV CONFIG] Applied ${envOverridesApplied.length} override(s) from environment variables: ${envOverridesApplied.join(", ")}`);
// ========= ENV VAR OVERRIDES END ========= //

const utils = require("./utils.js");
global.utils = utils;
const { colors } = utils;

global.temp = {
    createThreadData: [],
    createUserData: [],
    createThreadDataError: [],
    filesOfGoogleDrive: {
        arraybuffer: {},
        stream: {},
        fileNames: {}
    },
    contentScripts: {
        cmds: {},
        events: {}
    }
};

const watchAndReloadConfig = (dir, type, prop, logName, onReload) => {
    let lastModified = fs.statSync(dir).mtimeMs;
    let isFirstModified = true;
    fs.watch(dir, (eventType) => {
        if (eventType === type) {
            const oldConfig = global.KuRuMiV3[prop];
            setTimeout(() => {
                try {
                    if (isFirstModified) {
                        isFirstModified = false;
                        return;
                    }
                    if (lastModified === fs.statSync(dir).mtimeMs) return;
                    global.KuRuMiV3[prop] = JSON.parse(fs.readFileSync(dir, 'utf-8'));
                    log.success(logName, `Reloaded ${dir.replace(process.cwd(), "")}`);
                    if (typeof onReload === "function") onReload();
                } catch (err) {
                    log.warn(logName, `Can't reload ${dir.replace(process.cwd(), "")}`);
                    global.KuRuMiV3[prop] = oldConfig;
                } finally {
                    lastModified = fs.statSync(dir).mtimeMs;
                }
            }, 200);
        }
    });
};

watchAndReloadConfig(dirConfigCommands, 'change', 'configCommands', 'CONFIG COMMANDS');
// Any command that writes config.json (admin add, whitelist add, prefix/lang toggles, etc.)
// lands here within ~200ms; auto-push a redacted copy to GitHub so these settings survive a
// VPS restart/wipe. See func/githubSync.js + func/envConfig.js (getSyncSafeConfig).
watchAndReloadConfig(dirConfig, 'change', 'config', 'CONFIG', () => {
    try {
        require("./func/githubSync.js").githubSyncConfigSoon("config.json changed");
    } catch (e) {
        log.warn("GITHUB SYNC", `Could not schedule config.json sync: ${e.message}`);
    }
});

global.KuRuMiV3.envGlobal = global.KuRuMiV3.configCommands.envGlobal;
global.KuRuMiV3.envCommands = global.KuRuMiV3.configCommands.envCommands;
global.KuRuMiV3.envEvents = global.KuRuMiV3.configCommands.envEvents;

const getText = global.utils.getText;

if (config.autoRestart) {
    const time = config.autoRestart.time;
    if (!isNaN(time) && time > 0) {
        utils.log.info("AUTO RESTART", getText("Goat", "autoRestart1", utils.convertTime(time, true)));
        setTimeout(() => {
            utils.log.info("AUTO RESTART", "Restarting...");
            process.exit(2);
        }, time);
    } else if (typeof time == "string" && time.match(/^((((\d+,)+\d+|(\d+(\/|-|#)\d+)|\d+L?|\*(\/\d+)?|L(-\d+)?|\?|[A-Z]{3}(-[A-Z]{3})?)?){5,7})$/gmi)) {
        utils.log.info("AUTO RESTART", getText("Goat", "autoRestart2", time));
        const cron = require("node-cron");
        cron.schedule(time, () => {
            utils.log.info("AUTO RESTART", "Restarting...");
            process.exit(2);
        });
    }
}

(async () => {
    const { gmailAccount } = config.credentials;
    const { email, clientId, clientSecret, refreshToken } = gmailAccount;
    const OAuth2 = google.auth.OAuth2;
    const OAuth2_client = new OAuth2(clientId, clientSecret);
    OAuth2_client.setCredentials({ refresh_token: refreshToken });
    let accessToken;
    try {
        accessToken = await OAuth2_client.getAccessToken();
    } catch (err) {
        utils.log.warn("GMAIL", "Google refresh token expired/revoked - mail features disabled. Update credentials.gmailAccount in config.json to re-enable. Bot will continue.");
    }
    const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        service: 'Gmail',
        auth: {
            type: 'OAuth2',
            user: email,
            clientId,
            clientSecret,
            refreshToken,
            accessToken
        }
    });
    async function sendMail({ to, subject, text, html, attachments }) {
        const mailOptions = { from: email, to, subject, text, html, attachments };
        return await transporter.sendMail(mailOptions);
    }
    global.utils.sendMail = sendMail;
    global.utils.transporter = transporter;
    
    try {
        const { data: { version } } = await axios.get("https://raw.githubusercontent.com/EpicDanger198/KuRuMi-V3/main/package.json");
        const currentVersion = require("./package.json").version;
        if (compareVersion(version, currentVersion) === 1) utils.log.master("NEW VERSION", getText("Goat", "newVersionDetected", colors.gray(currentVersion), colors.hex("#eb6a07", version), colors.hex("#eb6a07", "node update")));
    } catch(e) {}

    try {
        const parentIdGoogleDrive = await utils.drive.checkAndCreateParentFolder("KuRuMiV3");
        utils.drive.parentID = parentIdGoogleDrive;
    } catch (err) {
        utils.log.warn("DRIVE", "Google Drive unavailable (" + (err && err.message ? err.message : err) + "). Continuing without Drive.");
    }
    require(`./bot/login/login.js`);
})();

function compareVersion(version1, version2) {
    const v1 = version1.split(".");
    const v2 = version2.split(".");
    for (let i = 0; i < 3; i++) {
        if (parseInt(v1[i]) > parseInt(v2[i])) return 1;
        if (parseInt(v1[i]) < parseInt(v2[i])) return -1;
    }
    return 0;
}

// ------------------- FALLBACK KEEP-ALIVE (only when dashboard is disabled) ------------------- //
// When the dashboard is on, dashboard/app.js owns the HTTP server (and exposes /ping).
// This prevents two servers fighting over the same port.
if (!config.dashBoard?.enable) {
    const fallbackApp = express();
    fallbackApp.get("/", (req, res) => res.send("KuRuMi-V3 is running"));
    fallbackApp.get("/ping", (req, res) => res.send("pong"));
    fallbackApp.listen(port, "0.0.0.0", () => log.info("SERVER", `Keep-alive server running on port ${port}`));
}
