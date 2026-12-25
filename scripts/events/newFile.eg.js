// Unloaded duplicate welcome draft; the maintained event lives in welcome.js.
const fs = require("fs-extra");
const path = require("node:path");
const { TMP_DIR, MAX_CARDS, getApiCard, canvasLib, buildCard } = require("./welcome");
const { getTime, drive } = global.utils;

// ---------- module ----------
module.exports = {
	config: {
		name: "welcome",
		version: "4.0",
		author: "Nisan",
		category: "events"
	},

	langs: {
		en: {
			session1: "🌅 morning",
			session2: "☀️ noon",
			session3: "🌇 afternoon",
			session4: "🌙 evening",
			multiple1: "you",
			multiple2: "you guys",
			defaultWelcomeMessage: `📌এ গ্রুপে জয়েন হওয়ার জন্য আপনাকে অসংখ্য ধন্যবাদ😊❤️\n\n╔━━❖❖👑❖❖━━╗\n ✨{userNameTag}🎀\n╚━━❖❖🤗❖❖━━╝\n\n  🥰❖😍❖☺️❖🤗❖😘\n💞💞𝗪𝗘𝗟𝗖𝗢𝗠𝗘💞💞\n
　　          ┊┊┊┊┊💜
　         　 ┊┊┊┊♥️
　　          ┊┊┊🖤
　　          ┊┊🤍
　　          ┊💚
　　          💛 \n\n『 {boxName} 』\n\n𒁍⃝⃝🥰গ্রুঁপেঁরঁ পঁক্ষঁ থেঁকেঁ♥⃝🪽\n\n𒁍⃝⃝꧁𝗪𝗘𝗟𝗟𝗖𝗢𝗠𝗘꧂♥⃝🪽\n\n📪এর গ্রুপে আপনাকে স্বাগতম।🌹\n\n📌এই গ্রুপের পক্ষ থেকে আপনাকে ভালোবাসা অবিরাম,আমার গ্রুপটি ভালো লাগলে গ্রুপের সাথে থাকুন।(ধন্যবাদ)\n𒁍⃝⃝🥰আ্ঁপ্ঁনি্ঁ এ্ঁই্ঁ গু্ঁরু্ঁপে্ঁর্ঁ👥{memberCount}না্ঁম্ব্ঁর্ঁ মে্ঁম্বা্ঁর্ঁ.\n\n🌹মনে রাখবেন সবাই একই গ্রুপে আছি মানে সবাই আমরা একে অপর এর ভাই বোন 🫂🥰\n\n🔰আশা করি সারা জীবন আমাদের পাশে থাকবেন🥰\n\n🙂যেকোনো প্রয়োজনে মেসেজ দিন⤵️\n╔━━━❖❖👑❖❖━━━╗\n✨গুরুপের এডমিনকে🎀\n╚━━━❖❖🤗❖❖━━━╝\n\n😘Love You My All New Members🤗\n💫 Have a nice {session}!\n\n👤 Added by: {inviter}`
		}
	},

	onStart: async ({ threadsData, message, event, api, getLang }) => {
		if (event.logMessageType !== "log:subscribe") return;
		console.log("👋 [welcome] subscribe event received:", {
			threadID: event.threadID,
			author: event.author,
			addedParticipants: event.logMessageData?.addedParticipants?.length || 0
		});

		const hours = parseInt(getTime("HH"), 10);
		const { threadID } = event;
		const { nickNameBot } = global.KuRuMiV3.config;
		const prefix = global.utils.getPrefix(threadID);
		const dataAddedParticipants = (event.logMessageData?.addedParticipants || []).map(user => ({
			userFbId: user.userFbId || user.id || user.userID,
			fullName: user.fullName || user.name || "New Member"
		})).filter(user => user.userFbId);
		if (dataAddedParticipants.length === 0) {
			console.warn("⚠️ [welcome] subscribe event has no valid addedParticipants");
			return;
		}

		// bot nije add hoile
		if (dataAddedParticipants.some((item) => item.userFbId == api.getCurrentUserID())) {
			if (nickNameBot) api.changeNickname(nickNameBot, threadID, api.getCurrentUserID());
			return message.send(
				`🤖 Thank you Baby for inviting me! 🌟\n🚀 Let's get started! Here's some useful information:\n- Bot Prefix: ${prefix} \n- To discover the list of available commands, type: ${prefix}help\n📚 Need assistance or have questions? Feel free to reach out admins anytime. Enjoy your time in the group! 🌈✨`
			);
		}

		// new member gula jomiye 1.5s por ekshathe welcome
		if (!global.temp.welcomeEvent[threadID]) {
			global.temp.welcomeEvent[threadID] = { joinTimeout: null, dataAddedParticipants: [] };
		}
		global.temp.welcomeEvent[threadID].dataAddedParticipants.push(...dataAddedParticipants);
		clearTimeout(global.temp.welcomeEvent[threadID].joinTimeout);

		global.temp.welcomeEvent[threadID].joinTimeout = setTimeout(async function () {
			const cardFiles = [];
			const newUsers = global.temp.welcomeEvent[threadID]?.dataAddedParticipants || [];
			// FIX: shuru tei clear, jate return/error holeo purono member abar welcome na pay
			delete global.temp.welcomeEvent[threadID];

			try {
				let threadData = await threadsData.get(threadID);
				if (!threadData) {
					console.warn("⚠️ [welcome] thread data missing, creating:", threadID);
					threadData = await threadsData.create(threadID);
				}
				if (!threadData) {
					throw new Error(`thread data could not be created for ${threadID}`);
				}
				if (threadData.settings?.sendWelcomeMessage == false) return;

				threadData.data = threadData.data || {};
				threadData.settings = threadData.settings || {};
				const dataBanned = threadData.data.banned_ban || [];
				const threadName = threadData.threadName || "this group";
				const userName = [], mentions = [], allowed = [];
				const seen = new Set();

				for (const user of newUsers) {
					if (seen.has(user.userFbId)) continue;
					seen.add(user.userFbId);
					if (dataBanned.some((item) => item.id == user.userFbId)) continue;
					userName.push(user.fullName);
					mentions.push({ tag: user.fullName, id: user.userFbId });
					allowed.push(user);
				}
				if (userName.length == 0) return;
				const multiple = allowed.length > 1;

				// inviter
				const inviterID = event.author || event.logMessageData?.inviter || event.senderID;
				let inviterName = "Unknown User";
				try {
					if (!inviterID) throw new Error("inviter ID is missing");
					const info = await api.getUserInfo(inviterID);
					inviterName = info[inviterID]?.name || "Unknown User";
				} catch { }

				// member count (FIX: fail korle threadsData theke nibe)
				let memberCount = 0;
				try {
					const threadInfo = await api.getThreadInfo(threadID);
					memberCount = threadInfo.participantIDs.length;
				} catch { }
				if (!memberCount && Array.isArray(threadData.members)) {
					memberCount = threadData.members.filter(m => m.inGroup !== false).length;
				}

				const sessionKey = hours <= 10 ? "session1" : hours <= 12 ? "session2" : hours <= 18 ? "session3" : "session4";
				const session = getLang(sessionKey);
				const sessionWord = session.replace(/^\S+\s/, "");
				const sessionName = sessionWord.charAt(0).toUpperCase() + sessionWord.slice(1);

				let { welcomeMessage = getLang("defaultWelcomeMessage") } = threadData.data || {};

				const form = {
					mentions: welcomeMessage.match(/\{userNameTag\}/g) ? mentions : null
				};

				welcomeMessage = welcomeMessage
					.replace(/\{userName\}|\{userNameTag\}/g, userName.join(", "))
					.replace(/\{boxName\}|\{threadName\}/g, threadName)
					.replace(/\{multiple\}/g, multiple ? getLang("multiple2") : getLang("multiple1"))
					.replace(/\{session\}/g, session)
					.replace(/\{inviter\}/g, inviterName)
					.replace(/\{memberCount\}/g, memberCount || "");

				// FIX: "Love You My All New Members" dui bar ashto
				const loveLine = "😘Love You My All New Members🤗";
				form.body = `𒁍⃝⃝♥️আসসালামু আলাইকুম♥⃝🪽\n\n${welcomeMessage}\n\n${welcomeMessage.includes(loveLine) ? "" : loveLine + "\n"}📌Welcome Set Your Nickname `;

				// admin set kora attachment (drive)
				const attachments = [];
				if (threadData.data?.welcomeAttachment) {
					const results = await Promise.allSettled(
						threadData.data.welcomeAttachment.map(file => drive.getFile(file, "stream"))
					);
					for (const r of results) if (r.status === "fulfilled") attachments.push(r.value);
				}

				// prottek new member er jonno card (max MAX_CARDS)
				// 1st: NISAN REST API, fail korle local 3D canvas card
				await fs.ensureDir(TMP_DIR);
				const cardUsers = allowed.slice(0, MAX_CARDS);
				for (const [i, user] of cardUsers.entries()) {
					const outPath = path.join(TMP_DIR, `welcome_card_${user.userFbId}_${Date.now()}.png`);
					const addedBy = inviterID == user.userFbId ? "" : inviterName;
					// ekshathe koyekjon join korle prottek jon alada member number pay
					const memberNum = memberCount ? memberCount - (allowed.length - 1 - i) : "";
					try {
						const buf = await getApiCard({
							name: user.fullName,
							threadName,
							members: memberCount,
							memberNum,
							addedBy,
							session: sessionWord,
							userID: user.userFbId
						});
						await fs.writeFile(outPath, buf);
						cardFiles.push(outPath);
						attachments.push(fs.createReadStream(outPath));
						continue;
					} catch (err) {
						console.error("⚠️ welcome API failed, local card use hobe:", err.message);
					}
					if (canvasLib) {
						try {
							await buildCard({
								fullName: user.fullName,
								threadName,
								memberCount: memberNum || memberCount,
								sessionName,
								isNight: sessionKey === "session4",
								inviterName: addedBy || null, // link diye nije join korle "Added by" dekhabe na
								userID: user.userFbId,
								outputPath: outPath
							});
							cardFiles.push(outPath);
							attachments.push(fs.createReadStream(outPath));
						} catch (err) {
							console.error("❌ welcome card error:", err.message);
						}
					}
				}

				if (attachments.length) form.attachment = attachments;

				await message.send(form);
				console.log("✅ [welcome] message sent:", threadID, "members:", allowed.length);
			} catch (err) {
				console.error("❌ welcome event error:", err);
			} finally {
				setTimeout(() => cardFiles.forEach(f => fs.unlink(f).catch(() => { })), 30000);
			}
		}, 1500);
	}
};
