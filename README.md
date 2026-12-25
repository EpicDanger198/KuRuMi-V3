<p align="center">
  <img src="assets/images/photo_2026-12-22_19-20-22.jpg" alt="KuRuMi-V3 Banner" width="100%">
</p>

<h1 align="center">🐱 KuRuMi-V3</h1>

<p align="center">
  <b>Advanced Facebook / Messenger Bot with Dashboard, Automation & AI</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-3.x-blue?style=for-the-badge">
  <img src="https://img.shields.io/badge/Node.js-20.x-green?style=for-the-badge">
  <img src="https://img.shields.io/badge/Status-Active-success?style=for-the-badge">
  <img src="https://img.shields.io/badge/License-MIT-purple?style=for-the-badge">
</p>

<p align="center">
  A Facebook Messenger bot built on <code>kurumi-fca</code>, with cookie-first login,
  environment-variable secrets, GitHub auto-sync, a web dashboard with a built-in
  AI assistant (STAI), and 200+ commands.
</p>

---

## 🚀 Overview

**KuRuMi-V3** একটি powerful Messenger bot system যা automation, AI commands, live dashboard এবং advanced control system প্রদান করে।

> 👨‍💻 Author: **NiSaN** / **N1SA9 / Nisan EditZ**  
> ⚡ Version: **3.x**  
> 📜 License: **MIT**

---

## ✨ Core Features

- ⚡ Real-time CPU, RAM, uptime monitoring
- 🤖 AI powered command system (STAI)
- 🔄 Auto restart & smart session handling
- 📊 Live dashboard with logs
- 🔐 Role-based secure command access
- 🔁 Instant config reload system
- 📧 Gmail OAuth2 email alerts
- 🔀 Account switching from the dashboard
- 🧠 Built-in Code Agent (Gemini) with approval before applying fixes

---

## 🧩 Access Control (Roles)

| Role | Access Level         |
|------|----------------------|
| 4    | Premium Users        |
| 3    | Developers           |
| 2    | Admins               |
| 1    | Group Administration |
| 0    | Public Users         |

> 🔐 Higher role = more power

### Restricted Commands

| Command  | Role | Function         |
|----------|------|------------------|
| blanche  | R    | AI Execution     |
| themeAI  | R    | Theme AI System  |

### Prefix setup in cmd

```js
usePrefix: true,   // must use prefix when calling cmd
usePrefix: false,  // no prefix needed
usePrefix: "awto", // default cmd — works both with and without prefix
```

---

## 📋 Requirements

- Node.js **20.x** (see `package.json` → `engines`)
- A Facebook account for the bot (cookies recommended; email/password works as a fallback)
- (Optional but recommended) MongoDB — the free tier at [mongodb.com/atlas](https://www.mongodb.com/atlas) is enough
- (Optional) A GitHub personal access token, if you want config/script changes to auto-push to a repo
- ✅ Stable internet connection
- ⚠️ Proper `config.json` setup required
- ❌ Invalid `account.txt` will prevent startup

---

## 📦 FCA Setup (kurumi-fca)

KuRuMi-V3 uses **kurumi-fca** as the Facebook Chat API.

### Install

```bash
npm install kurumi-fca
```

### Usage in your project

```js
const login = require("kurumi-fca");

login({ appState: JSON.parse(require("fs").readFileSync("account.txt", "utf8")) }, (err, api) => {
    if (err) return console.error(err);
    console.log("✅ Logged in!");

    api.listenMqtt((err, event) => {
        if (err) return console.error(err);
        api.sendMessage("Hello!", event.threadID);
    });
});
```

### fca.js config (select FCA package)

```js
const fcaList = {
    kurumifca: "kurumi-fca",   // ← default, use this
};
const defaultFca = "kurumifca";
module.exports = { fcaList, defaultFca };
```

> 🔗 NPM: [npmjs.com/package/kurumi-fca](https://www.npmjs.com/package/kurumi-fca)  
> 🔗 GitHub: [github.com/N1SA9EDITZ/KURUMI-FCA](https://github.com/N1SA9EDITZ/KURUMI-FCA)

---

## ⚡ Quick Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Start Bot

```bash
npm start
```

`npm start` runs `node index.js`, which spawns the bot process (`KuRuMi.js`) and
automatically restarts it if it crashes.

### 3. Dashboard Access

Open `http://<your-host>:<dashBoard.port>`. Set the dashboard password through
`dashBoard.passwordProtection.password` in `config.json` or the `DASHBOARD_PASSWORD`
environment variable. Do not use default credentials in a public deployment.

---

## 🔐 Logging In (cookies first, password fallback)

The bot tries, in this order:

1. **`account.txt`**: paste your Facebook cookies here (JSON array of `{key, value, domain, path, ...}`,
   a Netscape-format cookie file, or an `EAAAA...` token). This is the fastest, most reliable method.
2. If `account.txt` is empty or invalid, it falls back to **email + password** from
   `config.json` → `facebookAccount` (or the environment variables below), including
   2FA if `facebookAccount.2FASecret` is set.

Keep both filled in. The bot always prefers cookies and only falls back to email/password
if the cookies stop working (cookie expired, account logged out, etc).

---

## ⚙️ Configuration — `config.json`

| Section | What it controls |
|---|---|
| `facebookAccount` | Bot's FB email/password/2FA secret (fallback login) |
| `prefix` | Command prefix, e.g. `!` |
| `usePrefix` | Global prefix on/off + an "admin no-prefix" list, managed with the `manageprefix` command |
| `mainAdmin` / `adminBot` | Owner / admin Facebook UIDs |
| `premiumUsers` / `devUsers` | Extra permission tiers |
| `whiteListMode` / `whiteListModeThread` | Restrict the bot to specific users/threads |
| `approval` | If `true`, the bot only replies in threads approved with the `mthread` command |
| `database` | `"type"`: `json`, `sqlite`, or `mongodb` (**mongodb recommended**, json is not stable long-term) |
| `credentials.gmailAccount` | Gmail OAuth creds for e-mail notifications |
| `dashBoard` | Web control panel on/off, port, password |
| `githubIntegration` | Auto-push config/script changes to a GitHub repo (see below) |
| `stai` | The built-in AI assistant used by the dashboard and the `!stai` command |
| `fcaPackage` | Selected FCA adapter (set from FCA Switcher) |
| `serverUptime` | A lightweight keep-alive HTTP server, used when `dashBoard` is off |

Every setting can be changed in the dashboard's **config.json** editor, by hand, or (for
secrets) via an environment variable.

---

## 🔑 Environment Variables (recommended for secrets)

If you don't want real passwords or tokens in `config.json` (which may get pushed to GitHub),
set these instead. **An env var always wins over the matching config.json value.**

| Variable | Overrides / purpose |
|---|---|
| `FB_EMAIL`, `FB_PASSWORD`, `FB_2FA_SECRET`, `FB_USER_AGENT`, `FB_PROXY`, `FB_I_USER` | `facebookAccount.*` |
| `MONGODB_URI` | `database.uriMongodb` |
| `GMAIL_EMAIL`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` | `credentials.gmailAccount.*` |
| `GRECAPTCHA_SITE_KEY`, `GRECAPTCHA_SECRET_KEY` | `credentials.gRecaptcha.*` |
| `DASHBOARD_PASSWORD` | `dashBoard.passwordProtection.password` |
| `GITHUB_TOKEN`, `GITHUB_REPO_OWNER`, `GITHUB_REPO_NAME`, `GITHUB_BRANCH` | `githubIntegration.*` |
| `STAI_OPENROUTER_API_KEY`, `STAI_GROQ_API_KEY`, `STAI_STFREE_API_TOKEN`, `STAI_STFREE_ACCOUNT_ID` | `stai.*.apiKey` / `apiToken` / `accountId` |
| `FACEBOOK_ACCESS_TOKEN` | Facebook Graph API access for the `fbstalk` command |
| `GEMINI_API_KEY` | Google Gemini for the `agent` command and Dashboard Code Agent |
| `RAPIDAPI_KEY` | RapidAPI access for the `fyp` command |
| `SESSION_SECRET` | Dashboard session signing (generated per boot if unset) |
| `PORT` | Dashboard/keep-alive port (Railway sets this automatically) |

Pushes to GitHub (config auto-sync or the dashboard's "save config.json" button) always
have these fields **blanked out**, so real secrets never leave the server.

---

## 🔄 GitHub Auto-Sync

So that a redeploy or crash never loses your admin lists, whitelist, prefix settings, premium users, etc:

1. Create a GitHub **personal access token** with `repo` permission.
2. Fill in `githubIntegration` in `config.json` (or set `GITHUB_TOKEN`, `GITHUB_REPO_OWNER`,
   `GITHUB_REPO_NAME` as env vars) and set `"enable": true`.
3. From then on:
   - Any command that edits `config.json` (admin/whitelist add, prefix toggle, premium add,
     language change, etc.) auto-pushes a commit a few seconds later.
   - Saving or deleting a command/event file from the dashboard's **Scripts** tab also pushes a commit.
   - `account.txt` and `account.txt2` are **never** synced, so your cookies stay private.

---

## 🖥️ Dashboard, Code Agent & STAI

From the dashboard you can:

- See live stats (threads, users, uptime, CPU/RAM) and a live console stream
- View the active bot account's name, UID, profile link, and profile picture
  (with `assets/images/logo.png` as fallback)
- Monitor pending/approved group chats and open groups from the approval list in the Messenger inbox
- Inspect group member names and IDs, with group pictures in the conversation list and header
- Inspect command details and switch loaded commands on or off
- Manage primary/secondary appstate from **Account Switch**. Paste a secondary JSON cookie array
  containing `c_user` and `xs`, enable Dashboard password protection and account switching, then
  choose which account to use. Switching restarts the bot. `account.txt2` and the saved selection
  stay local and are excluded from Git. The status API never returns cookie values. Error-triggered
  auto-switching is not supported.
- Browse and edit project files, `scripts/cmds`, and `scripts/events`
- Edit `config.json` and `account.txt` directly
- Read and send text in Messenger groups and DMs through the active bot account, with sender
  names, UIDs, and profile pictures shown
- Reply to individual messages or add a 👍, ❤️, 😂, 😮, 😢, or 😡 reaction from the Messenger Inbox
- Open **Friends & Requests** to view friends, accept message requests, or open Facebook's friend-request page
- Filter inbox conversations by groups or DMs, and enable bot command replies to DMs (commands still
  use the configured prefix and permission checks)
- Use the **Code Agent** to scan JavaScript source, review a proposed fix, then explicitly approve
  applying it. The selected file and prompt go to Google Gemini only after confirmation. Do not
  send confidential code or secrets.
- Switch the login adapter between `kurumi-fca`, `fca-unofficial`, and `fb-chat-api` in **FCA Switcher**.
  The original `fb-chat-api` npm package was unpublished, so that selection is a compatibility alias
  backed by `fca-unofficial`. The choice is saved as `fcaPackage` and takes effect after a restart.
- Responsive dark-glass interface with reduced-motion support

### The Messenger `stai` command

Set `stai.provider` (or type `!stai -provider <name>` as the bot owner):

| Provider | Needs | Notes |
|---|---|---|
| `stfree` | Nothing, ships with a working free key | **Used automatically** as a fallback if your chosen provider has no API key |
| `groq` | API key from [console.groq.com](https://console.groq.com) | Fast, generous free tier |
| `openrouter` | API key from [openrouter.ai](https://openrouter.ai) | Widest model choice (Gemini, GPT, Claude, …) |

The `stai` command can read project files for context but does **not** run shell commands or write files.

---

## 🔣 Prefix Management

Use the `manageprefix` (alias `mp`) command (owner/admin only):

```
!manageprefix status                 # show current settings
!manageprefix global true|false      # require a prefix at all, globally
!manageprefix admin true|false       # require a prefix for admins specifically
!manageprefix adduid <uid>           # let this UID use commands without a prefix
!manageprefix removeuid <uid>
!manageprefix listuid
```

---

## 🚀 Deployment Guide

### 🔷 Railway

1. Push the repo to GitHub.
2. Log in to [Railway](https://railway.app) → Create New Project → Deploy from GitHub.
3. Select the repository. Railway uses the `Dockerfile` and `railway.json`.
4. Set your environment variables (see above) in the **Variables** tab. At minimum set
   `MONGODB_URI` (if using MongoDB) and either pre-fill `account.txt` or set `FB_EMAIL` / `FB_PASSWORD`.
5. Start command: `node index.js`

Railway details:
- The Dockerfile installs the system libraries (cairo, pango, jpeg, gif, rsvg) needed to build
  the optional `canvas` package for image-card commands.
- `restartPolicyType` is `ALWAYS`, so Railway restarts the service after a crash. `index.js` also
  restarts the bot process if it exits unexpectedly.
- The dashboard/keep-alive server binds to `process.env.PORT`, so Railway sees a healthy service.
- Railway does not sleep long-running services on its own, but continuous operation depends on
  your plan/credits and Railway's availability. Restart policies recover from crashes but cannot
  guarantee zero downtime.

### 🔶 Render

1. Log in to [Render](https://render.com) → Create New Web Service.
2. Connect the GitHub repository.
3. Build command: `npm install`
4. Start command: `node index.js`

---

## 🛠️ Troubleshooting

- **Bot won't log in**: clear `account.txt` so it falls back to `facebookAccount` email/password,
  or export fresh cookies and paste them into `account.txt`.
- **Build fails on Railway (`canvas` / `node-gyp` errors)**: make sure the service uses this repo's
  Dockerfile, which installs the required system libraries.
- **`fbstalk` reports a missing token**: set `FACEBOOK_ACCESS_TOKEN` in Railway's Variables. If a
  token was ever committed to source, revoke it and create a new one.
- **`fyp` reports a missing key**: set `RAPIDAPI_KEY`. Rotate any RapidAPI key that may have been exposed.
- **`agent` reports a missing key**: create a Gemini API key in Google AI Studio and set `GEMINI_API_KEY`.
  `agent confirm <bug description>` sends that text to Gemini's free tier, so don't include
  confidential code, credentials, or personal data.
- **Dashboard shows "Session expired" immediately**: set `SESSION_SECRET`, or log in again.
- **Admin/whitelist/prefix changes revert after a restart**: check `githubIntegration.enable` is
  `true` and the token/repo are correct. Railway redeploys from Git, so without GitHub auto-sync,
  in-chat config changes are lost on redeploy. Section "GitHub Auto-Sync" above solves this.

---

## ⭐ Support & Contribution

If you like this project:

- ⭐ Star the repository
- 🍴 Fork & customize
- 🛠️ Contribute improvements

---

## 📜 License

This project is licensed under the MIT License.

---

<p align="center"><sub>KuRuMi V3 — maintained by N1SA9 / Nisan EditZ · Made with ❤️ by NiSaN</sub></p>
