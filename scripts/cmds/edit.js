const axios = require("axios");
const FormData = require("form-data");
const fs = require("fs-extra");
const path = require("path");

const BASE_URL = "https://www.noobs-api.pro.bd";

// message-এ reaction দেওয়ার helper (ব্যর্থ হলে crash করবে না)
function react(api, emoji, messageID) {
  try {
    api.setMessageReaction(emoji, messageID, () => {}, true);
  } catch (_) {}
}

// Facebook-এর ছবি public host-এ upload করে direct URL ফেরত দেয়
async function uploadToHost(imageUrl) {
  const img = await axios.get(imageUrl, { responseType: "arraybuffer", timeout: 60000 });
  const form = new FormData();
  form.append("reqtype", "fileupload");
  form.append("fileToUpload", Buffer.from(img.data), {
    filename: "image.jpg",
    contentType: "image/jpeg",
  });
  const res = await axios.post("https://catbox.moe/user/api.php", form, {
    headers: form.getHeaders(),
    timeout: 60000,
  });
  const link = String(res.data || "").trim();
  if (!link.startsWith("http")) throw new Error("Image upload failed");
  return link;
}

// Response থেকে ছবি (base64 বা URL) বের করে
async function getImageFromResponse(data) {
  if (data?.image && typeof data.image === "string") {
    if (data.image.startsWith("data:image")) {
      return Buffer.from(data.image.split(",")[1], "base64");
    }
    if (data.image.startsWith("http")) {
      const r = await axios.get(data.image, { responseType: "arraybuffer", timeout: 120000 });
      return Buffer.from(r.data);
    }
  }
  return null;
}

module.exports = {
  config: {
    name: "edit",
    aliases: ["geminiedit"],
    version: "2.1",
    author: "N1SA9",
    countDown: 8,
    role: 0,
    category: "google",
    guide: {
      en: "{pn} <instruction>  (reply to an image)",
    },
  },

  onStart: async ({ api, args, event }) => {
    const instruction = args.join(" ").trim();
    const imageUrl = event.messageReply?.attachments?.[0]?.url;

    if (!imageUrl) {
      react(api, "❌", event.messageID);
      return api.sendMessage(
        "❌ একটি ছবিতে reply দিয়ে লিখুন, যেমন: -edit Add bold white text GHOST at the bottom",
        event.threadID,
        event.messageID,
      );
    }
    if (!instruction) {
      react(api, "❌", event.messageID);
      return api.sendMessage(
        "❌ কী পরিবর্তন করতে চান লিখুন, যেমন: -edit Add bold white text GHOST at the bottom",
        event.threadID,
        event.messageID,
      );
    }

    const tmpPath = path.join(__dirname, `edit_${Date.now()}.png`);
    react(api, "⏳", event.messageID);

    try {
      const publicUrl = await uploadToHost(imageUrl);

      const response = await axios.get(`${BASE_URL}/geminipro`, {
        params: {
          text: instruction,
          image: publicUrl,
          provider: "free",
          format: "image",
        },
        responseType: "arraybuffer",
        timeout: 180000,
        validateStatus: () => true,
      });

      const contentType = String(response.headers["content-type"] || "");
      let buffer = null;

      if (contentType.startsWith("image/")) {
        buffer = Buffer.from(response.data);
      } else {
        let json = null;
        try {
          json = JSON.parse(Buffer.from(response.data).toString("utf8"));
        } catch (_) {}

        if (json?.status === false) {
          react(api, "❌", event.messageID);
          return api.sendMessage(
            `❌ ${json.error || "Image edit failed"}${json.details ? `\n${json.details}` : ""}`,
            event.threadID,
            event.messageID,
          );
        }
        buffer = await getImageFromResponse(json);
      }

      if (!buffer || !buffer.length) {
        react(api, "❌", event.messageID);
        return api.sendMessage(
          "❌ ছবি তৈরি করা যায়নি। আবার চেষ্টা করুন।",
          event.threadID,
          event.messageID,
        );
      }

      await fs.writeFile(tmpPath, buffer);
      react(api, "✅", event.messageID);
      return api.sendMessage(
        { body: "✅ Done", attachment: fs.createReadStream(tmpPath) },
        event.threadID,
        () => { try { fs.unlinkSync(tmpPath); } catch (_) {} },
        event.messageID,
      );
    } catch (error) {
      try { fs.unlinkSync(tmpPath); } catch (_) {}
      react(api, "❌", event.messageID);
      console.error("Edit Error:", error.message);
      return api.sendMessage(
        `❌ Error: ${error.message}`,
        event.threadID,
        event.messageID,
      );
    }
  },
};