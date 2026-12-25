const axios = require("axios");
const fs = require("fs-extra");
const path = require("path");

const baseApiUrl = async () => {
  const base = await axios.get(
    `https://noobs-api-team-url.vercel.app/N1SA9/baseApiUrl.json`,
    { timeout: 15000 }
  );
  return String(base.data?.mostakimv2 || "").replace(/\/+$/, "");
};

module.exports = {
  config: {
    name: "tts",
    aliases: ["say", "speak"],
    version: "1.0",
    author: "𝐍𝐢 𝐒 𝐚𝐍",
    countDown: 5,
    role: 0,
    shortDescription: {
      en: "Convert text to speech audio",
      bn: "টেক্সটকে অডিও ভয়েসে রূপান্তর করুন"
    },
    longDescription: {
      en: "Fetches TTS audio from Ghost API via baseApiUrl and sends it to Messenger",
      bn: "baseApiUrl দিয়ে Ghost API থেকে TTS অডিও এনে মেসেঞ্জারে পাঠায়"
    },
    category: "media",
    guide: {
      en: "{pn} <text> or reply to a message",
      bn: "{pn} <লেখা> অথবা কোনো মেসেজে রিপ্লাই দিন"
    }
  },

  onStart: async function ({ api, event, args, message }) {
    const react = (emoji) => {
      try {
        api.setMessageReaction(emoji, event.messageID, () => {}, true);
      } catch (_) {}
    };

    const repliedText = event?.messageReply?.body || "";
    const text = (args.join(" ").trim() || repliedText.trim());

    if (!text) {
      react("❌");
      return message.reply("❌ কোনো লেখা দাও বা মেসেজে রিপ্লাই করো। যেমন: `tts Hello world`");
    }

    const cacheDir = path.join(__dirname, "cache");
    await fs.ensureDir(cacheDir);
    const audioPath = path.join(cacheDir, `tts_${Date.now()}.mp3`);

    react("⏳");

    try {
      const baseUrl = await baseApiUrl();
      if (!baseUrl) {
        react("❌");
        return message.reply("❌ Base API URL পাওয়া যায়নি।");
      }

      const apiUrl = `${baseUrl}/tts?text=${encodeURIComponent(text)}`;
      const res = await axios.get(apiUrl, {
        headers: { Accept: "application/json" },
        timeout: 25000
      });

      const data = res.data;
      const rawAudioUrl = data?.audioUrl || data?.url || data?.voice || "";

      if (!data || data.status === false || !rawAudioUrl) {
        react("❌");
        return message.reply("❌ TTS অডিও পাওয়া যায়নি।");
      }

      const audioUrl = /^https?:\/\//i.test(rawAudioUrl)
        ? rawAudioUrl
        : `${baseUrl}/${String(rawAudioUrl).replace(/^\/+/, "")}`;

      const audioRes = await axios.get(audioUrl, {
        responseType: "stream",
        timeout: 60000,
        headers: { "User-Agent": "Mozilla/5.0" }
      });

      const writer = fs.createWriteStream(audioPath);
      audioRes.data.pipe(writer);

      await new Promise((resolve, reject) => {
        writer.on("finish", resolve);
        writer.on("error", reject);
        audioRes.data.on("error", reject);
      });

      await message.reply({
        attachment: fs.createReadStream(audioPath)
      });

      react("🔊");
    } catch (err) {
      console.error("TTS CMD ERROR:", err);
      react("❌");
      await message.reply(`❌ TTS তৈরিতে সমস্যা হয়েছে: ${err.message}`);
    } finally {
      setTimeout(() => {
        fs.remove(audioPath).catch(() => {});
      }, 6000);
    }
  }
};
