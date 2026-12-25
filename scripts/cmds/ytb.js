const axios = require("axios");
const yts = require("yt-search");

const APIS = "https://raw.githubusercontent.com/aryannix/stuffs/master/raw/apis.json";
const FB_REACT = { loading: "⏰", success: "✅", error: "❌" };

let cachedBase = null;

async function getApiBase() {
  if (cachedBase) return cachedBase;
  for (let i = 0; i < 2; i++) {
    try {
      const { data } = await axios.get(APIS, { timeout: 15000 });
      if (data && typeof data.api === "string" && data.api.trim()) {
        cachedBase = data.api.trim().replace(/\/+$/, "");
        return cachedBase;
      }
    } catch (_) {}
  }
  return null;
}

async function sendReaction(emoji, message, event, apiContext) {
  try {
    const api = (global.KuRuMiV3 && global.KuRuMiV3.fcaApi) || (global.client && global.client.api) || apiContext;
    if (api && typeof api.setMessageReaction === "function") {
      api.setMessageReaction(emoji, event.messageID, () => {}, event.threadID);
    } else if (message && typeof message.react === "function") {
      await message.react(emoji);
    }
  } catch (_) {}
}

function getThumbStream(url) {
  return global.utils.getStreamFromURL(url).catch(() => null);
}

module.exports = {
  config: {
    name: "ytb",
    version: "0.0.2",
    role: 0,
    author: "N1SA9",
    countDown: 5,
    longDescription: "Search and download YouTube video/audio",
    category: "media",
    guide: {
      en: "{pn} -v <query|url>\n{pn} -a <query|url>"
    }
  },

  onStart: async function ({ message, event, args, api }) {
    const sub = (args[0] || "").toLowerCase();
    if (sub !== "-v" && sub !== "-a") {
      return message.reply("❌ Usage: ytb -v <query|url> (Video) or ytb -a <query|url> (Audio)");
    }

    const query = args.slice(1).join(" ").trim();
    if (!query) return message.reply("❌ Provide a search query or YouTube URL.");

    const type = sub === "-v" ? "video" : "audio";
    const base = await getApiBase();
    if (!base) return message.reply("❌ API service unavailable.");

    if (query.startsWith("http")) {
      return downloadMedia(base, query, type, message, event, api);
    }

    try {
      await sendReaction(FB_REACT.loading, message, event, api);
      const search = await yts(query);
      const results = search.videos.slice(0, 6);
      if (!results.length) throw new Error("No results found.");

      let txt = `🔍 Results for: ${query}\n\n`;
      results.forEach((v, i) => {
        txt += `${i + 1}. ${v.title}\n⏱️ ${v.timestamp} | 👤 ${v.author.name}\n\n`;
      });
      txt += `Reply with a number (1-6) to download ${type}.`;

      const thumbs = await Promise.all(results.map(v => getThumbStream(v.thumbnail)));

      await sendReaction(FB_REACT.success, message, event, api);

      const msg = await message.reply({ body: txt, attachment: thumbs.filter(Boolean) });
      
      global.KuRuMiV3.onReply.set(msg.messageID, {
        commandName: "ytb",
        messageID: msg.messageID,
        author: event.senderID,
        results,
        type,
        base
      });

    } catch (e) {
      await sendReaction(FB_REACT.error, message, event, api);
      return message.reply(`❌ ${e.message}`);
    }
  },

  onReply: async function ({ message, event, Reply, api }) {
    const { results, type, base } = Reply;
    const num = parseInt(event.body);

    if (isNaN(num) || num < 1 || num > results.length) {
      return message.reply(`❌ Invalid selection. Choose 1-${results.length}`);
    }

    const selected = results[num - 1];
    try { await message.unsend(Reply.messageID); } catch (_) {}
    
    return downloadMedia(base, selected.url, type, message, event, api);
  }
};

async function downloadMedia(base, url, type, message, event, api) {
  try {
    await sendReaction(FB_REACT.loading, message, event, api);
    const { data } = await axios.get(`${base}/ytdown?url=${encodeURIComponent(url)}`, { timeout: 120000 });

    if (!data || data.status !== true || !data.data) throw new Error(data.message || "Download failed");

    const info = data.data;
    let downloadUrl = null;
    let label = "";

    if (type === "video") {
      downloadUrl = info.video?.downloadUrl;
      label = `🎬 ${info.video?.label || "Video"} (${info.video?.size_label || "Unknown size"})`;
    } else {
      downloadUrl = info.audio?.mp3?.downloadUrl || info.audio?.m4a?.downloadUrl;
      label = `🎵 Audio`;
    }

    if (!downloadUrl) throw new Error("No download URL available.");

    const stream = await global.utils.getStreamFromURL(downloadUrl);
    await sendReaction(FB_REACT.success, message, event, api);

    return message.reply({
      body: `✅ ${info.title || "YouTube Media"}\n${label}`,
      attachment: stream
    });
  } catch (e) {
    await sendReaction(FB_REACT.error, message, event, api);
    return message.reply(`❌ ${e.message}`);
  }
}
