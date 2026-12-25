/**
 * Centralized environment-variable overrides for config.json.
 *
 * Goal: nobody should have to keep Facebook passwords, database URIs,
 * OAuth secrets or the dashboard password in plaintext inside config.json
 * (a file that can end up committed/synced to GitHub). Set the matching
 * environment variable on your VPS/host instead - config.json keeps working
 * as a fallback for anyone who hasn't migrated yet.
 *
 * Priority for every secret: process.env.<VAR> > existing config.json value.
 */

const ENV_MAP = [
	// Facebook login (email/password fallback login - cookies in account.txt are tried first)
	{ env: "FB_EMAIL", path: ["facebookAccount", "email"] },
	{ env: "FB_PASSWORD", path: ["facebookAccount", "password"] },
	{ env: "FB_2FA_SECRET", path: ["facebookAccount", "2FASecret"] },
	{ env: "FB_USER_AGENT", path: ["facebookAccount", "userAgent"] },
	{ env: "FB_PROXY", path: ["facebookAccount", "proxy"] },
	{ env: "FB_I_USER", path: ["facebookAccount", "i_user"] },

	// Database
	{ env: "MONGODB_URI", path: ["database", "uriMongodb"] },

	// Gmail OAuth (used for sending mail / 2FA email notices)
	{ env: "GMAIL_EMAIL", path: ["credentials", "gmailAccount", "email"] },
	{ env: "GMAIL_CLIENT_ID", path: ["credentials", "gmailAccount", "clientId"] },
	{ env: "GMAIL_CLIENT_SECRET", path: ["credentials", "gmailAccount", "clientSecret"] },
	{ env: "GMAIL_REFRESH_TOKEN", path: ["credentials", "gmailAccount", "refreshToken"] },

	// Google reCAPTCHA (dashboard login protection, if used)
	{ env: "GRECAPTCHA_SITE_KEY", path: ["credentials", "gRecaptcha", "siteKey"] },
	{ env: "GRECAPTCHA_SECRET_KEY", path: ["credentials", "gRecaptcha", "secretKey"] },

	// Dashboard password
	{ env: "DASHBOARD_PASSWORD", path: ["dashBoard", "passwordProtection", "password"] },

	// GitHub auto-sync (also read directly via process.env.GITHUB_TOKEN by scripts/cmds/cmd.js;
	// kept here too so every part of the bot that reads config.githubIntegration.token sees it)
	{ env: "GITHUB_TOKEN", path: ["githubIntegration", "token"] },
	{ env: "GITHUB_REPO_OWNER", path: ["githubIntegration", "repoOwner"] },
	{ env: "GITHUB_REPO_NAME", path: ["githubIntegration", "repoName"] },
	{ env: "GITHUB_BRANCH", path: ["githubIntegration", "branch"] },

	// STAI (dashboard + !stai chat command) provider API keys
	{ env: "STAI_OPENROUTER_API_KEY", path: ["stai", "openrouter", "apiKey"] },
	{ env: "STAI_GROQ_API_KEY", path: ["stai", "groq", "apiKey"] },
	{ env: "STAI_STFREE_API_TOKEN", path: ["stai", "stfree", "apiToken"] },
	{ env: "STAI_STFREE_ACCOUNT_ID", path: ["stai", "stfree", "accountId"] }
];

// Fields that must NEVER be written back to a file that gets synced to GitHub,
// no matter whether they came from config.json or from an env var override.
const SYNC_SAFE_REDACT_PATHS = [
	["facebookAccount", "email"],
	["facebookAccount", "password"],
	["facebookAccount", "2FASecret"],
	["facebookAccount", "i_user"],
	["database", "uriMongodb"],
	["credentials", "gmailAccount", "email"],
	["credentials", "gmailAccount", "clientId"],
	["credentials", "gmailAccount", "clientSecret"],
	["credentials", "gmailAccount", "refreshToken"],
	["credentials", "gRecaptcha", "siteKey"],
	["credentials", "gRecaptcha", "secretKey"],
	["dashBoard", "passwordProtection", "password"],
	["githubIntegration", "token"],
	["stai", "openrouter", "apiKey"],
	["stai", "groq", "apiKey"],
	["stai", "stfree", "apiToken"]
];

function getAtPath(obj, pathArr) {
	let cur = obj;
	for (const key of pathArr) {
		if (cur == null) return undefined;
		cur = cur[key];
	}
	return cur;
}

function setAtPath(obj, pathArr, value) {
	let cur = obj;
	for (let i = 0; i < pathArr.length - 1; i++) {
		const key = pathArr[i];
		if (typeof cur[key] !== "object" || cur[key] === null) cur[key] = {};
		cur = cur[key];
	}
	cur[pathArr[pathArr.length - 1]] = value;
}

/**
 * Mutates `config` in place: any field that has a matching, non-empty
 * environment variable gets overridden. Returns the list of {env, path}
 * entries that were actually applied (for a one-line startup log - never
 * log the values themselves).
 */
function applyEnvOverrides(config) {
	const applied = [];
	for (const { env, path } of ENV_MAP) {
		const value = process.env[env];
		if (value !== undefined && value !== "") {
			setAtPath(config, path, value);
			applied.push(env);
		}
	}
	return applied;
}

/**
 * Returns a deep copy of `config` with every secret field blanked out.
 * Use this (never the live config object) for anything that leaves the
 * server: GitHub auto-sync, dashboard "view config" pages, logs, etc.
 */
function getSyncSafeConfig(config) {
	const copy = JSON.parse(JSON.stringify(config));
	for (const path of SYNC_SAFE_REDACT_PATHS) {
		if (getAtPath(copy, path) !== undefined) setAtPath(copy, path, "");
	}
	return copy;
}

module.exports = { applyEnvOverrides, getSyncSafeConfig, ENV_MAP, SYNC_SAFE_REDACT_PATHS };
