const activeThreads = new Map();
const activeMessages = new Map();
const activeMessageRequests = new Map();
const avatarUrlCache = new Map();
const allowedReactions = new Map([
	["👍", "👍"],
	["❤️", "❤"],
	["😂", "😂"],
	["😮", "😮"],
	["😢", "😢"],
	["😡", "😡"]
]);

function getActiveApi() {
	const api = global.KuRuMiV3?.fcaApi;
	if (!api || typeof api.getThreadList !== "function" ||
		typeof api.getThreadHistory !== "function" ||
		typeof api.sendMessage !== "function")
		return null;
	return api;
}

function getSessionKey(req) {
	return req.sessionID || req.ip;
}

function validateThreadId(value) {
	if (typeof value !== "string" || !/^\d{1,100}$/.test(value))
		return null;
	return value;
}

function validateMessageID(value) {
	if (typeof value !== "string" || !value.trim() || value.length > 500 || /[\u0000-\u001f]/.test(value))
		return null;
	return value;
}

function addProfiles(profiles, data) {
	if (Array.isArray(data)) {
		for (const profile of data) {
			const id = String(profile?.id || profile?.userID || "");
			if (id && profile && typeof profile === "object")
				profiles.set(id, profile);
		}
	} else if (data && typeof data === "object") {
		for (const [key, profile] of Object.entries(data)) {
			const id = String(profile?.id || profile?.userID || key);
			if (id && profile && typeof profile === "object")
				profiles.set(id, profile);
		}
	}
}

function hasActiveMessage(req, threadID, messageID) {
	return activeMessages.get(getSessionKey(req))?.get(threadID)?.has(messageID) === true;
}

async function streamImage(res, imageUrl, fileName) {
	const imageStream = await global.utils.getStreamFromURL(imageUrl, fileName);
	const responseType = String(imageStream.headers?.["content-type"] || "").split(";")[0].trim();
	const contentType = /^image\/(?:jpeg|png|gif|webp|avif)$/i.test(responseType)
		? responseType
		: "image/jpeg";
	res.set("Content-Type", contentType);
	res.set("Cache-Control", "private, max-age=900");
	imageStream.once("error", error => {
		console.error("Dashboard inbox image stream failed:", error.message);
		if (res.headersSent)
			res.destroy(error);
		else
			res.status(502).json({ error: "Unable to load this image." });
	});
	imageStream.pipe(res);
}

async function getCachedAvatarUrl(usersData, userID) {
	const cached = avatarUrlCache.get(userID);
	if (cached?.url && cached.expiresAt > Date.now())
		return cached.url;

	let pending = cached?.pending;
	if (!pending) {
		pending = Promise.resolve().then(() => usersData.getAvatarUrl(userID));
		avatarUrlCache.set(userID, { pending, expiresAt: 0 });
	}

	try {
		const avatarUrl = await pending;
		if (typeof avatarUrl !== "string" || !/^https:\/\//i.test(avatarUrl))
			throw new Error("Profile image service returned an invalid URL.");
		avatarUrlCache.set(userID, { url: avatarUrl, expiresAt: Date.now() + 15 * 60 * 1000 });
		return avatarUrl;
	} catch (error) {
		if (avatarUrlCache.get(userID)?.pending === pending)
			avatarUrlCache.delete(userID);
		throw error;
	}
}

function registerInboxRoutes(app) {
	app.get("/api/inbox/threads", async (req, res) => {
		const api = getActiveApi();
		if (!api)
			return res.status(503).json({ error: "The bot is not logged in or this FCA package does not support inbox operations." });

		try {
			const limit = Math.max(1, Math.min(Number.parseInt(req.query.limit, 10) || 50, 100));
			const result = await api.getThreadList(limit, null, ["INBOX"]);
			const threads = (Array.isArray(result) ? result : [])
				.filter(thread => typeof thread?.threadID === "string" || typeof thread?.threadID === "number")
				.map(thread => ({
					threadID: String(thread.threadID),
					name: String(thread.name || thread.threadID),
					isGroup: Boolean(thread.isGroup ?? ((thread.participantIDs || thread.participants || []).length > 2)),
					hasImage: typeof thread.imageSrc === "string" && /^https:\/\//i.test(thread.imageSrc),
					unreadCount: Number(thread.unreadCount) || 0,
					snippet: String(thread.snippet || "").slice(0, 240),
					timestamp: Number(thread.timestamp) || 0
				}));
			const sessionKey = getSessionKey(req);
			activeThreads.set(sessionKey, new Set(threads.map(thread => thread.threadID)));
			activeMessages.delete(sessionKey);
			res.json({ botID: String(api.getCurrentUserID?.() || ""), threads });
		} catch (error) {
			console.error("Dashboard inbox thread list failed:", error.message);
			res.status(502).json({ error: "Unable to load Messenger conversations." });
		}
	});

	app.get("/api/inbox/avatars/:userID", async (req, res) => {
		const userID = String(req.params.userID || "");
		const usersData = global.db?.usersData;
		const getStreamFromURL = global.utils?.getStreamFromURL;
		if (!/^\d{1,100}$/.test(userID))
			return res.status(400).json({ error: "Invalid profile ID." });
		if (typeof usersData?.getAvatarUrl !== "function" || typeof getStreamFromURL !== "function")
			return res.status(503).json({ error: "Profile images are unavailable right now." });

		try {
			const avatarUrl = await getCachedAvatarUrl(usersData, userID);
			await streamImage(res, avatarUrl, `inbox-avatar-${userID}.jpg`);
		} catch (error) {
			console.error("Dashboard inbox avatar lookup failed:", error.message);
			res.status(502).json({ error: "Unable to load this profile picture." });
		}
	});

	app.get("/api/inbox/threads/:threadID/avatar", async (req, res) => {
		const api = getActiveApi();
		const threadID = validateThreadId(req.params.threadID);
		if (!api || typeof api.getThreadInfo !== "function" || typeof global.utils?.getStreamFromURL !== "function")
			return res.status(503).json({ error: "Group images are unavailable from the active bot." });
		if (!threadID || !activeThreads.get(getSessionKey(req))?.has(threadID))
			return res.status(403).json({ error: "Refresh the conversation list before loading this group image." });

		try {
			const threadInfo = await api.getThreadInfo(threadID);
			const participantIDs = Array.isArray(threadInfo?.participantIDs) ? threadInfo.participantIDs : [];
			const isGroup = typeof threadInfo?.isGroup === "boolean" ? threadInfo.isGroup : participantIDs.length > 2;
			const imageUrl = String(threadInfo?.imageSrc || "");
			if (!isGroup)
				return res.status(400).json({ error: "This conversation does not have a group image." });
			if (!/^https:\/\//i.test(imageUrl))
				return res.status(404).json({ error: "This group has no profile picture." });

			await streamImage(res, imageUrl, `inbox-group-${threadID}.jpg`);
		} catch (error) {
			console.error("Dashboard inbox group image failed:", error.message);
			if (!res.headersSent)
				res.status(502).json({ error: "Unable to load this group picture." });
			else
				res.destroy(error);
		}
	});

	app.get("/api/inbox/threads/:threadID/members", async (req, res) => {
		const api = getActiveApi();
		const threadID = validateThreadId(req.params.threadID);
		if (!api || typeof api.getThreadInfo !== "function")
			return res.status(503).json({ error: "Group member information is unavailable from the active FCA package." });
		if (!threadID)
			return res.status(400).json({ error: "Invalid conversation ID." });
		if (!activeThreads.get(getSessionKey(req))?.has(threadID))
			return res.status(403).json({ error: "Refresh the conversation list before opening this group." });

		try {
			const threadInfo = await api.getThreadInfo(threadID);
			const rawIDs = Array.isArray(threadInfo?.participantIDs) ? threadInfo.participantIDs : [];
			const participantIDs = [...new Set(rawIDs.map(participant =>
				String(typeof participant === "object" ? participant?.id || participant?.userID || "" : participant)
			).filter(id => /^\d{1,100}$/.test(id)))];
			const isGroup = typeof threadInfo?.isGroup === "boolean"
				? threadInfo.isGroup
				: participantIDs.length > 2;
			if (!isGroup)
				return res.status(400).json({ error: "This conversation is not a group." });
			if (!participantIDs.length)
				throw new Error("FCA returned no group participants.");

			const profiles = new Map();
			addProfiles(profiles, threadInfo.userInfo);

			const missingIDs = participantIDs.filter(id => !String(profiles.get(id)?.name || "").trim());
			if (missingIDs.length && typeof api.getUserInfo === "function") {
				for (let offset = 0; offset < missingIDs.length; offset += 50) {
					addProfiles(profiles, await api.getUserInfo(missingIDs.slice(offset, offset + 50)));
				}
			}

			const nicknames = threadInfo.nicknames && typeof threadInfo.nicknames === "object"
				? threadInfo.nicknames
				: {};
			const members = participantIDs.map(userID => ({
				userID,
				name: String(profiles.get(userID)?.name || nicknames[userID] || "").trim() || "Name unavailable"
			})).sort((a, b) => a.name.localeCompare(b.name) || a.userID.localeCompare(b.userID));

			res.json({
				threadID,
				threadName: String(threadInfo.threadName || threadInfo.name || threadID),
				missingNameCount: members.filter(member => member.name === "Name unavailable").length,
				members
			});
		} catch (error) {
			console.error("Dashboard inbox group members failed:", error.message);
			res.status(502).json({ error: "Unable to load members for this group." });
		}
	});

	app.get("/api/inbox/threads/:threadID/messages", async (req, res) => {
		const api = getActiveApi();
		const threadID = validateThreadId(req.params.threadID);
		if (!api)
			return res.status(503).json({ error: "The bot is not logged in or this FCA package does not support inbox operations." });
		if (!threadID)
			return res.status(400).json({ error: "Invalid conversation ID." });
		if (!activeThreads.get(getSessionKey(req))?.has(threadID))
			return res.status(403).json({ error: "Refresh the conversation list before opening this thread." });

		try {
			const limit = Math.max(1, Math.min(Number.parseInt(req.query.limit, 10) || 40, 100));
			const result = await api.getThreadHistory(threadID, limit, null);
			const messages = Array.isArray(result) ? result : result?.messages;
			if (!Array.isArray(messages))
				throw new Error("FCA returned an invalid message history.");

			const visibleMessages = messages.map(message => ({
				messageID: String(message.messageID || ""),
				senderID: String(message.senderID || ""),
				senderName: String(message.senderName || message.senderID || "Unknown"),
				body: typeof message.body === "string" ? message.body : "",
				timestamp: Number(message.timestamp) || 0,
				isUnsent: Boolean(message.isUnsent || message.unsent)
			})).filter(message => message.body || message.isUnsent);
			const senderIDs = [...new Set(visibleMessages.map(message => message.senderID)
				.filter(senderID => /^\d{1,100}$/.test(senderID)))];
			const profiles = new Map();
			let profileLookupFailed = false;
			if (senderIDs.length && typeof api.getUserInfo === "function") {
				try {
					for (let offset = 0; offset < senderIDs.length; offset += 50) {
						addProfiles(profiles, await api.getUserInfo(senderIDs.slice(offset, offset + 50)));
					}
				} catch (error) {
					profileLookupFailed = true;
					console.warn("Dashboard inbox sender profile lookup failed:", error.message);
				}
			}

			const formattedMessages = visibleMessages.map(message => {
				return {
					...message,
					senderName: String(profiles.get(message.senderID)?.name || message.senderName || message.senderID || "Unknown"),
					avatarUrl: /^\d{1,100}$/.test(message.senderID)
						? `/api/inbox/avatars/${encodeURIComponent(message.senderID)}`
						: ""
				};
			});
			const sessionKey = getSessionKey(req);
			const threadMessages = activeMessages.get(sessionKey) || new Map();
			threadMessages.set(threadID, new Set(formattedMessages.map(message => message.messageID).filter(Boolean)));
			activeMessages.set(sessionKey, threadMessages);

			res.json({
				threadID,
				messages: formattedMessages,
				profileLookupFailed,
				profileUnavailableCount: formattedMessages.filter(message =>
					!profiles.get(message.senderID)?.name || !message.avatarUrl
				).length
			});
		} catch (error) {
			console.error("Dashboard inbox history failed:", error.message);
			res.status(502).json({ error: "Unable to load messages for this conversation." });
		}
	});

	app.get("/api/inbox/friends", async (req, res) => {
		const api = getActiveApi();
		if (!api)
			return res.status(503).json({ error: "The bot is not logged in or this FCA package does not support friend lists." });

		try {
			let result;
			if (typeof api.friendList === "function")
				result = await api.friendList();
			else if (typeof api.getFriendsList === "function")
				result = await api.getFriendsList();
			else
				return res.status(503).json({ error: "The active FCA package does not support friend lists." });

			const friends = Array.isArray(result) ? result : result?.friends;
			if (!Array.isArray(friends))
				throw new Error("FCA returned an invalid friend list.");
			res.json({
				friendCount: Number(result?.friendCount || result?.totalCount) || friends.length,
				friends: friends.map(friend => ({
					userID: String(friend.userID || friend.id || ""),
					name: String(friend.name || friend.fullName || friend.firstName || "Unknown")
				})).filter(friend => /^\d{1,100}$/.test(friend.userID))
			});
		} catch (error) {
			console.error("Dashboard friend list failed:", error.message);
			res.status(502).json({ error: "Unable to load the bot account's friend list." });
		}
	});

	app.get("/api/inbox/message-requests", async (req, res) => {
		const api = getActiveApi();
		if (!api)
			return res.status(503).json({ error: "The bot is not logged in or this FCA package does not support Messenger requests." });

		try {
			const result = await api.getThreadList(100, null, ["PENDING"]);
			const requests = (Array.isArray(result) ? result : [])
				.filter(thread => typeof thread?.threadID === "string" || typeof thread?.threadID === "number")
				.map(thread => ({
					threadID: String(thread.threadID),
					name: String(thread.name || thread.threadID),
					snippet: String(thread.snippet || "").slice(0, 180),
					timestamp: Number(thread.timestamp) || 0
				}));
			activeMessageRequests.set(getSessionKey(req), new Set(requests.map(request => request.threadID)));
			res.json({ requests });
		} catch (error) {
			console.error("Dashboard Messenger requests failed:", error.message);
			res.status(502).json({ error: "Unable to load Messenger message requests." });
		}
	});

	app.post("/api/inbox/message-requests/:threadID/accept", async (req, res) => {
		const api = getActiveApi();
		const threadID = validateThreadId(req.params.threadID);
		if (!api || typeof api.handleMessageRequest !== "function")
			return res.status(503).json({ error: "The active FCA package does not support accepting Messenger requests." });
		if (!threadID || !activeMessageRequests.get(getSessionKey(req))?.has(threadID))
			return res.status(400).json({ error: "Refresh the message-request list before accepting this request." });

		try {
			await api.handleMessageRequest(threadID, true);
			activeMessageRequests.get(getSessionKey(req)).delete(threadID);
			res.json({ success: true });
		} catch (error) {
			console.error("Dashboard Messenger request acceptance failed:", error.message);
			res.status(502).json({ error: "Unable to accept this Messenger request." });
		}
	});

	app.post("/api/inbox/messages", async (req, res) => {
		const api = getActiveApi();
		const threadID = validateThreadId(req.body?.threadID);
		const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
		const requestedReplyID = req.body?.replyToMessageID;
		const replyToMessageID = requestedReplyID == null || requestedReplyID === ""
			? null
			: validateMessageID(requestedReplyID);
		if (!api)
			return res.status(503).json({ error: "The bot is not logged in or this FCA package does not support inbox operations." });
		if (!threadID || !activeThreads.get(getSessionKey(req))?.has(threadID))
			return res.status(400).json({ error: "Select a conversation from the inbox list first." });
		if (requestedReplyID != null && requestedReplyID !== "" && !replyToMessageID)
			return res.status(400).json({ error: "Invalid message to reply to." });
		if (replyToMessageID && !hasActiveMessage(req, threadID, replyToMessageID))
			return res.status(400).json({ error: "Refresh this conversation before replying to that message." });
		if (!body || body.length > 2000)
			return res.status(400).json({ error: "Message text must contain 1 to 2000 characters." });

		try {
			if (replyToMessageID)
				await api.sendMessage(body, threadID, null, replyToMessageID);
			else
				await api.sendMessage(body, threadID);
			res.json({ success: true });
		} catch (error) {
			console.error("Dashboard inbox send failed:", error.message);
			res.status(502).json({ error: "Messenger could not send the message." });
		}
	});

	app.post("/api/inbox/reactions", async (req, res) => {
		const api = getActiveApi();
		const threadID = validateThreadId(req.body?.threadID);
		const messageID = validateMessageID(req.body?.messageID);
		const reaction = typeof req.body?.reaction === "string" ? req.body.reaction : "";
		if (!api || typeof api.setMessageReaction !== "function")
			return res.status(503).json({ error: "Message reactions are unavailable from the active FCA package." });
		if (!threadID || !activeThreads.get(getSessionKey(req))?.has(threadID))
			return res.status(400).json({ error: "Select a conversation from the inbox list first." });
		if (!messageID || !hasActiveMessage(req, threadID, messageID))
			return res.status(400).json({ error: "Refresh this conversation before reacting to that message." });
		if (!allowedReactions.has(reaction))
			return res.status(400).json({ error: "Choose a supported reaction." });

		try {
			await api.setMessageReaction(allowedReactions.get(reaction), messageID, null, true);
			res.json({ success: true });
		} catch (error) {
			console.error("Dashboard inbox reaction failed:", error.message);
			res.status(502).json({ error: "Messenger could not add that reaction." });
		}
	});
}

module.exports = { registerInboxRoutes };
