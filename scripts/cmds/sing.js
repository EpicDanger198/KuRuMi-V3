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
    name: "song",
    aliases: ["music", "audio"],
    version: "1.4",
    author: "𝐍𝐢 𝐒 𝐚𝐍",
    countDown: 10,
    role: 0,
    shortDescription: {
      en: "Download and play a song with thumbnail",
      bn: "থাম্বনেইলসহ গান ডাউনলোড করে প্লে করুন"
    },
    longDescription: {
      en: "Fetches base API URL dynamically, gets audio stream and thumbnail, reacts to the message, and sends both to Messenger",
      bn: "ডাইনামিক baseApiUrl থেকে অডিও স্ট্রিম ও থাম্বনেইল নিয়ে মেসেজে রিঅ্যাক্টসহ পাঠায়"
    },
    category: "media",
    guide: {
      en: "{pn} <song name or youtube url>",
      bn: "{pn} <গানের নাম বা YouTube লিঙ্ক>"
    }
  },

  onStart: async function ({ api, event, args, message }) {
    const react = (emoji) => {
      try {
        api.setMessageReaction(emoji, event.messageID, () => {}, true);
      } catch (_) {}
    };

    const query = args.join(" ").trim();
    if (!query) {
      react("❌");
      return message.reply("❌ গানের নাম বা লিঙ্ক দাও। যেমন: `song majboor`");
    }

    const cacheDir = path.join(__dirname, "cache");
    await fs.ensureDir(cacheDir);

    const ts = Date.now();
    const audioPath = path.join(cacheDir, `song_${ts}.mp3`);
    const thumbPath = path.join(cacheDir, `thumb_${ts}.jpg`);

    react("⏳");
    const waitMsg = await message.reply("⏳ গান খোঁজা হচ্ছে, একটু অপেক্ষা করো...");

    try {
      const baseUrl = await baseApiUrl();
      if (!baseUrl) {
        react("❌");
        return message.reply("❌ Base API URL পাওয়া যায়নি।");
      }

      const apiUrl = `${baseUrl}/api/song?url=${encodeURIComponent(query)}`;
      const { data } = await axios.get(apiUrl, { timeout: 25000 });

      if (!data || !data.status || !data.url) {
        react("❌");
        return message.reply("❌ গান পাওয়া যায়নি বা API রেসপন্স দেয়নি।");
      }

      const title = data.title || "Unknown Title";
      const duration = data.duration || "N/A";

      let hasThumb = false;
      if (data.thumbnail) {
        try {
          const thumbRes = await axios.get(data.thumbnail, {
            responseType: "arraybuffer",
            timeout: 15000
          });
          await fs.writeFile(thumbPath, Buffer.from(thumbRes.data));
          hasThumb = true;
        } catch (_) {
          hasThumb = false;
        }
      }

      const audioUrl = /^https?:\/\//i.test(data.url)
        ? data.url
        : `${baseUrl}/${String(data.url).replace(/^\/+/, "")}`;

      const audioRes = await axios.get(audioUrl, {
        responseType: "stream",
        timeout: 60000,
        headers: {
          "User-Agent": "Mozilla/5.0"
        }
      });

      const writer = fs.createWriteStream(audioPath);
      audioRes.data.pipe(writer);

      await new Promise((resolve, reject) => {
        writer.on("finish", resolve);
        writer.on("error", reject);
        audioRes.data.on("error", reject);
      });

      const infoBody = `🎵 **Title:** ${title}\n⏱️ **Duration:** ${duration}`;

      if (hasThumb) {
        await message.reply({
          body: infoBody,
          attachment: fs.createReadStream(thumbPath)
        });
      } else {
        await message.reply(infoBody);
      }

      await message.reply({
        attachment: fs.createReadStream(audioPath)
      });

      react("🎵");

      if (waitMsg?.messageID) {
        api.unsendMessage(waitMsg.messageID).catch(() => {});
      }
    } catch (err) {
      console.error("SONG CMD ERROR:", err);
      react("❌");
      await message.reply(`❌ গান ডাউনলোডে সমস্যা হয়েছে: ${err.message}`);
    } finally {
      setTimeout(() => {
        fs.remove(audioPath).catch(() => {});
        fs.remove(thumbPath).catch(() => {});
      }, 6000);
    }
  }
};
