const axios = require("axios");
const fs = require("fs");

const baseApiUrl = async () => {
  const base = await axios.get(
    `https://noobs-api-team-url.vercel.app/N1SA9/baseApiUrl.json`,
  );
  return base.data.api;
};

module.exports = {
  config: {
    name: "sing",
    version: "1.1.6",
    aliases: ["music", "play"],
    author: "N1SA9",
    countDown: 5,
    role: 0,
    description: {
      en: "Download audio from YouTube"
    },
    category: "media",
    guide: {
      en: "{pn} [<song name>|<song link>]:" + "\n   Example:" + "\n{pn} chipi chipi chapa chapa"
    }
  },

  onStart: async ({ api, args, event, commandName, message }) => {
    const checkurl = /^(?:https?:\/\/)?(?:m\.|www\.)?(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))((\w|-){11})(?:\S+)?$/;
    const urlYtb = checkurl.test(args[0]);

    if (urlYtb) {
      const match = args[0].match(checkurl);
      const videoID = match ? match[1] : null;
      const fileName = `audio_${Date.now()}.mp3`;
      try {
        const { data: { title, downloadLink } } = await axios.get(
          `${await baseApiUrl()}/ytDl3?link=${videoID}&format=mp3`
        );
        return api.sendMessage({
          body: title,
          attachment: await dipto(downloadLink, fileName)
        }, event.threadID, () => safeUnlink(fileName), event.messageID);
      } catch (err) {
        safeUnlink(fileName);
        console.error("Sing link Error:", err.message);
        return api.sendMessage("❌ Audio download failed.", event.threadID, event.messageID);
      }
    }

    let keyWord = args.join(" ");
    keyWord = keyWord.includes("?feature=share") ? keyWord.replace("?feature=share", "") : keyWord;
    const maxResults = 6;
    let result;
    try {
      result = ((await axios.get(`${await baseApiUrl()}/ytFullSearch?songName=${encodeURIComponent(keyWord)}`)).data).slice(0, maxResults);
    } catch (err) {
      return api.sendMessage("❌ An error occurred: " + err.message, event.threadID, event.messageID);
    }
    if (!result || result.length == 0)
      return api.sendMessage("⭕ No search results match the keyword: " + keyWord, event.threadID, event.messageID);

    let msg = "";
    let i = 1;
    const thumbnails = [];
    for (const info of result) {
      thumbnails.push(diptoSt(info.thumbnail, 'photo.jpg'));
      msg += `${i++}. ${info.title}\nTime: ${info.time}\nChannel: ${info.channel.name}\n\n`;
    }

    api.sendMessage({
      body: msg + "Reply to this message with a number want to listen",
      attachment: await Promise.all(thumbnails)
    }, event.threadID, (err, info) => {
      global.KuRuMiV3.onReply.set(info.messageID, {
        commandName,
        messageID: info.messageID,
        author: event.senderID,
        result
      });
    }, event.messageID);
  },

  onReply: async ({ event, api, Reply }) => {
    let downloadLink;
    const fileName = `audio_${Date.now()}_${Math.floor(Math.random() * 1e6)}.mp3`;
    try {
      const { result } = Reply;
      const choice = parseInt(event.body);
      if (!isNaN(choice) && choice <= result.length && choice > 0) {
        const infoChoice = result[choice - 1];
        const idvideo = infoChoice.id;
        const { data: { title, downloadLink: dl, quality } } = await axios.get(
          `${await baseApiUrl()}/ytDl3?link=${idvideo}&format=mp3`
        );
        downloadLink = dl;
        await api.unsendMessage(Reply.messageID);
        await api.sendMessage({
          body: `• Title: ${title}\n• Quality: ${quality}`,
          attachment: await dipto(downloadLink, fileName)
        }, event.threadID, () => safeUnlink(fileName), event.messageID);
      } else {
        api.sendMessage(`Invalid choice. Please enter a number between 1 and ${Reply.result.length}.`, event.threadID, event.messageID);
      }
    } catch (error) {
      safeUnlink(fileName);
      console.error("Sing onReply Error:", error.message);
      api.sendMessage(
        "⭕ Sorry, audio download failed or the file is too large." + (downloadLink ? "\n" + downloadLink : ""),
        event.threadID,
        event.messageID
      );
    }
  }
};

function safeUnlink(file) {
  try {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch (_) {}
}

async function dipto(url, pathName) {
  const response = (await axios.get(url, { responseType: "arraybuffer" })).data;
  fs.writeFileSync(pathName, Buffer.from(response));
  return fs.createReadStream(pathName);
}

async function diptoSt(url, pathName) {
  const response = await axios.get(url, { responseType: "stream" });
  response.data.path = pathName;
  return response.data;
}