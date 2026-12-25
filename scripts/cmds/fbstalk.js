const axios = require("axios");


function convert(time) {
	const date = new Date(time);
	const year = date.getFullYear();
	const month = date.getMonth() + 1;
	const day = date.getDate();
	const hours = date.getHours();
	const minutes = date.getMinutes();
	const seconds = date.getSeconds();
	const formattedDate = `${day < 10 ? "0" + day : day}/${month < 10 ? "0" + month : month}/${year}||${hours < 10 ? "0" + hours : hours}:${minutes < 10 ? "0" + minutes : minutes}:${seconds < 10 ? "0" + seconds : seconds}`;
	return formattedDate;
}

const headers = {
	"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 12_0 like) Version/12.0 eWebKit/605.1.15 (KHTML, like Gecko) Version/12.0 Mobile/15E148 Safari/604.1",
	"accept": "application/json, text/plain, */*"
};

module.exports = {
	config: {
		name: "fbstalk",
		aliases: ["fbstalk"],
		version: "1.0",
		author: "N1SA9",
		countDown: 5,
		role: 0,
		shortDescription: "Get info using uid/mention/reply to a message",
		longDescription: {
			en: "Get info using uid/mention/reply to a message",
		},
		category: "𝗜𝗡𝗙𝗢",
		guide: {
			en: "{pn}reply/uid/@mention",
		},
	},

	onStart: async function ({ api, event, args }) {
		const token = process.env.FACEBOOK_ACCESS_TOKEN;
		if (!token)
			return api.sendMessage("Set FACEBOOK_ACCESS_TOKEN in the service environment to use this command.", event.threadID, event.messageID);

		const id = event.messageReply?.senderID
			|| Object.keys(event.mentions || {})[0]
			|| args[0]
			|| event.senderID;

		try {
			const { data } = await axios.get(`https://graph.facebook.com/${encodeURIComponent(id)}`, {
				params: {
					fields: "id,name,first_name,link,created_time,gender,relationship_status,birthday,subscribers.limit(0)",
					access_token: token
				},
				headers
			});
			const avatar = await axios.get(`https://graph.facebook.com/${encodeURIComponent(id)}/picture`, {
				params: { width: 1500, height: 1500, access_token: token },
				responseType: "stream"
			});

			return api.sendMessage({
				body: `•——INFORMATION——•
Name: ${data.name || "No data!"}
First name: ${data.first_name || "No data!"}
Creation Date: ${data.created_time ? convert(data.created_time) : "No data!"}
Profile link: ${data.link || "No data!"}
Gender: ${data.gender || "No data!"}
Relationship Status: ${data.relationship_status || "No data!"}
Birthday: ${data.birthday || "No data!"}
Follower(s): ${data.subscribers?.summary?.total_count ?? "No data!"}
•——END——•`,
				attachment: avatar.data
			}, event.threadID, event.messageID);
		} catch (err) {
			console.error("fbstalk error:", err);
			return api.sendMessage(`Error: ${err.message}`, event.threadID, event.messageID);
		}
	}
};
