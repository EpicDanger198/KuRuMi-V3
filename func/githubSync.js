/**
 * Shared GitHub auto-sync helper.
 *
 * scripts/cmds/cmd.js already had a working "save a scripts/cmds/<file>.js file
 * to GitHub" implementation (install/delete). This module generalizes that same
 * approach (GitHub Contents API, token from config.githubIntegration.token or
 * process.env.GITHUB_TOKEN) so ANY part of the bot can push a file - most
 * importantly config.json, so things set through chat commands (admin UIDs,
 * whitelist ids, premium/dev users, prefix settings, language, ...) survive a
 * VPS wipe/restart instead of only living on local disk.
 *
 * config.json itself can contain secrets (Facebook password, DB uri, OAuth
 * secrets, dashboard password). Never push the raw config object - always go
 * through getSyncSafeConfig() from envConfig.js first, which blanks those
 * fields out. githubSyncConfigSoon() below already does this for you.
 */
const axios = require("axios");

function getGithubCfg() {
	try {
		const cfg = { ...(global.KuRuMiV3.config.githubIntegration || {}) };
		cfg.token = process.env.GITHUB_TOKEN || cfg.token || "";
		return cfg;
	}
	catch (_) {
		return {};
	}
}

function ghReady(gh) {
	return !!(gh.enable && gh.autoCommit !== false && gh.token && gh.repoOwner && gh.repoName);
}

function ghExcluded(gh, repoPath) {
	const fileName = repoPath.split("/").pop();
	return (gh.excludeFiles || []).some(f => f == fileName || f == repoPath);
}

function ghMessage(gh, action, label) {
	const timestamp = new Date().toISOString();
	return (gh.commitMessage || "Auto-sync: {action} - {timestamp}")
		.replace("{action}", `${action} ${label}`)
		.replace("{timestamp}", timestamp);
}

function ghRequest(gh, method, repoPath, data) {
	return axios({
		method,
		url: `https://api.github.com/repos/${gh.repoOwner}/${gh.repoName}/contents/${repoPath}`,
		data,
		headers: {
			Authorization: `Bearer ${gh.token}`,
			Accept: "application/vnd.github+json",
			"User-Agent": "KuRuMi-V3"
		},
		timeout: 20000
	});
}

/**
 * Save/overwrite a single file at `repoPath` (path inside the repo, e.g.
 * "scripts/cmds/foo.js" or "config.json") with `content` (utf8 string).
 */
async function githubSaveFile(repoPath, content, label) {
	const gh = getGithubCfg();
	if (!ghReady(gh) || ghExcluded(gh, repoPath)) return "skipped";
	const branch = gh.branch || "main";
	const body = {
		message: ghMessage(gh, "update", label || repoPath),
		content: Buffer.from(content, "utf8").toString("base64"),
		branch
	};
	try {
		const r = await ghRequest(gh, "get", `${repoPath}?ref=${branch}`);
		body.sha = r.data.sha;
	}
	catch (_) { /* file doesn't exist yet on GitHub - plain create */ }
	await ghRequest(gh, "put", repoPath, body);
	return "saved";
}

async function githubCreateFile(repoPath, content, label) {
	const gh = getGithubCfg();
	if (!gh.enable || !gh.token || !gh.repoOwner || !gh.repoName) {
		const error = new Error("GitHub integration or its token/repository settings are not configured.");
		error.code = "GITHUB_NOT_CONFIGURED";
		throw error;
	}
	if (ghExcluded(gh, repoPath)) {
		const error = new Error("This file is excluded from GitHub sync.");
		error.code = "GITHUB_FILE_EXCLUDED";
		throw error;
	}

	const branch = gh.branch || "main";
	try {
		await ghRequest(gh, "get", `${repoPath}?ref=${branch}`);
		const error = new Error("The file already exists on GitHub; it was not overwritten.");
		error.code = "GITHUB_FILE_EXISTS";
		throw error;
	} catch (error) {
		if (error.code === "GITHUB_FILE_EXISTS" || error.response?.status !== 404)
			throw error;
	}

	await ghRequest(gh, "put", repoPath, {
		message: ghMessage(gh, "create", label || repoPath),
		content: Buffer.from(content, "utf8").toString("base64"),
		branch
	});
	return "created";
}

async function githubDeleteFile(repoPath, label) {
	const gh = getGithubCfg();
	if (!ghReady(gh) || ghExcluded(gh, repoPath)) return "skipped";
	const branch = gh.branch || "main";
	const r = await ghRequest(gh, "get", `${repoPath}?ref=${branch}`);
	await ghRequest(gh, "delete", repoPath, {
		message: ghMessage(gh, "delete", label || repoPath),
		sha: r.data.sha,
		branch
	});
	return "deleted";
}

// ---------------------------------------------------------------------------
// Debounced config.json sync: a burst of commands (admin add, whitelist add,
// prefix toggle...) in a short time should produce ONE GitHub commit a couple
// seconds after the last change, not one commit per write.
// ---------------------------------------------------------------------------
let configSyncTimer = null;
function githubSyncConfigSoon(reason) {
	try {
		const gh = getGithubCfg();
		if (!ghReady(gh)) return;
		if (configSyncTimer) clearTimeout(configSyncTimer);
		configSyncTimer = setTimeout(async () => {
			configSyncTimer = null;
			try {
				const { getSyncSafeConfig } = require("./envConfig.js");
				const safeConfig = getSyncSafeConfig(global.KuRuMiV3.config);
				await githubSaveFile("config.json", JSON.stringify(safeConfig, null, 2), reason || "config.json");
			}
			catch (e) {
				console.error("GitHub config sync failed:", e.response?.data?.message || e.message);
			}
		}, 3000);
	}
	catch (e) {
		console.error("GitHub config sync scheduling failed:", e.message);
	}
}

// ---------------------------------------------------------------------------
// Compatibility shim for dashboard/app.js, which was written against a
// `global.utils.getGitHubSync()` API (enabled/autoCommit/syncFile(action,
// absolutePath, content)) that never actually existed anywhere in this repo -
// every dashboard "save/delete a script file" call silently no-op'd. Wires
// that same call shape onto the real githubSaveFile/githubDeleteFile helpers
// above so "synced to GitHub" in the dashboard is no longer a lie.
function toRepoPath(absoluteOrRelativePath) {
	const path = require("path");
	const abs = path.isAbsolute(absoluteOrRelativePath) ? absoluteOrRelativePath : path.join(process.cwd(), absoluteOrRelativePath);
	return path.relative(process.cwd(), abs).replace(/\\/g, "/");
}

function getGitHubSync() {
	const gh = getGithubCfg();
	return {
		enabled: !!gh.enable,
		autoCommit: gh.autoCommit !== false,
		async syncFile(action, filePath, content) {
			try {
				const repoPath = toRepoPath(filePath);
				const label = repoPath.split("/").pop();
				if (action === "delete") {
					const result = await githubDeleteFile(repoPath, label);
					return { success: result === "deleted" };
				}
				const result = await githubSaveFile(repoPath, content == null ? "" : String(content), label);
				return { success: result === "saved" };
			}
			catch (e) {
				return { success: false, message: e.response?.data?.message || e.message };
			}
		}
	};
}

module.exports = {
	getGithubCfg,
	ghReady,
	ghExcluded,
	ghMessage,
	ghRequest,
	githubSaveFile,
	githubCreateFile,
	githubDeleteFile,
	githubSyncConfigSoon,
	getGitHubSync
};
