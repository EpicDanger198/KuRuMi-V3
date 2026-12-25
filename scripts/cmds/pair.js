const { getStreamFromURL } = global.utils;

function randPercent() {
	return Math.floor(Math.random() * 36) + 65; // 65-100%
}

module.exports = {
	config: {
		name: "pair",
		aliases: ["couple", "pairup"],
		version: "3.0",
		author: "N1SA9",
		role: 0,
		shortDescription: {
			en: "Pair with a mention, a replied-to person, or a random opposite-gender member"
		},
		category: "love",
		guide: "{pn}  -> random pair\n"
			+ "{pn} @mention  -> pair you with the mentioned person\n"
			+ "{pn} @mention1 @mention2  -> pair those two people\n"
			+ "(reply to someone's message with {pn})  -> pair you with them"
	},

	onStart: async function ({ event, threadsData, message, usersData }) {
		try {
			const uidI = event.senderID;
			const mentionIDs = Object.keys(event.mentions || {});
			let id1, id2;

			if (mentionIDs.length >= 2) {
				[id1, id2] = mentionIDs;
			}
			else if (mentionIDs.length === 1) {
				id1 = uidI;
				id2 = mentionIDs[0];
			}
			else if (event.messageReply?.senderID) {
				id1 = uidI;
				id2 = event.messageReply.senderID;
			}
			else {
				const threadData = await threadsData.get(event.threadID);
				const myInfo = threadData.members.find(m => m.userID === uidI);
				const myGender = myInfo?.gender;
				const oppositeGender = myGender === "FEMALE" ? "MALE" : myGender === "MALE" ? "FEMALE" : null;

				let pool = threadData.members.filter(m => m.inGroup && m.userID !== uidI);
				if (oppositeGender) {
					const narrowed = pool.filter(m => m.gender === oppositeGender);
					if (narrowed.length > 0) pool = narrowed;
				}

				if (pool.length === 0)
					return message.reply("❌ কাউকে পাওয়া গেলো না পেয়ার করার জন্য, গ্রুপে আর কেউ নেই।");

				id1 = uidI;
				id2 = pool[Math.floor(Math.random() * pool.length)].userID;
			}

			if (id1 === id2)
				return message.reply("❌ নিজের সাথে নিজেকে পেয়ার করা যায় না 😅");

			const [name1, name2, avatarUrl1, avatarUrl2] = await Promise.all([
				usersData.getName(id1),
				usersData.getName(id2),
				usersData.getAvatarUrl(id1),
				usersData.getAvatarUrl(id2)
			]);

			const body = `•Everyone congratulates the new couple:\n    ❤️${name1}💕${name2}❤️\nLove percentage: "${randPercent()} % 🤭"\nCompatibility ratio: "${randPercent()} % 💕"\n\nCongratulations 🥳`;

			return message.reply({
				body,
				mentions: [{ tag: name1, id: id1 }, { tag: name2, id: id2 }],
				attachment: [
					await getStreamFromURL(avatarUrl1, "pair_1.png"),
					await getStreamFromURL(avatarUrl2, "pair_2.png")
				]
			});
		}
		catch (error) {
			console.error("pair error:", error);
			return message.reply("❌ পেয়ার করতে একটা সমস্যা হয়েছে, আবার চেষ্টা করুন।");
		}
	}
};
