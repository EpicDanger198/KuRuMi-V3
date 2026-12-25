const axios = require("axios");
const { shorten } = require('tinyurl');
let _cachedBaseApiUrl = null;
const baseApiUrl = async () => {
  if (_cachedBaseApiUrl) return _cachedBaseApiUrl;
  const base = await axios.get(
    `https://noobs-api-team-url.vercel.app/N1SA9/baseApiUrl.json`
  );
  return (_cachedBaseApiUrl = base.data.api);
};

module.exports = {
config: {
name: "removebg",
aliases: ["rbg"],
version: "1.0",
role: 0,
author: "N1SA9", // khing Aryan and Aiyan mahi fan
category: "utility",
cooldowns: 5,
countDown: 5,
guide: {
en: "removebg reply with a image"
}
},
onStart: async ({ api, event }) => {
try {
if (event.messageReply && event.messageReply.attachments[0]?.url) {
const imageUrl = event.messageReply.attachments[0].url;
const response = await axios.get(`${await baseApiUrl()}/rmbg?url=${await shorten(imageUrl)}`, { responseType: 'stream' });
api.sendMessage({
attachment: response.data
}, event.threadID, event.messageID);
} else {
api.sendMessage("Please reply to an image to remove its background.", event.threadID);
}
} catch (e) {
api.sendMessage("An error occurred while processing the command.", event.threadID);
}
}
};
