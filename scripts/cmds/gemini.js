const axios = require("axios");

const baseApiUrl = async () => {
  const base = await axios.get(
    "https://noobs-api-team-url.vercel.app/N1SA9/baseApiUrl.json",
  );
  return base.data.mostakimv2;
};

function extractAnswer(data) {
  if (!data) return null;
  if (typeof data === "string") return data;
  return data.answer || data.content || data.dipto || data.result || null;
}

// শুধু user-এর নিজের লেখা prompt নেয়; bot-এর পুরোনো message reply হলে attachment নেয় না
function getImageUrl(event) {
  const reply = event.messageReply;
  if (!reply) return null;
  // bot-এর নিজের message-এর ছবি নেওয়া হবে না
  if (String(reply.senderID) === String(global.KuRuMiV3?.botID || event.botID || "")) return null;
  return reply.attachments?.[0]?.url || null;
}

module.exports = {
  config: {
    name: "gemini",
    version: "1.3",
    author: "N1SA9",
    description: "Gemini AI chat (text or image reply)",
    countDown: 5,
    role: 0,
    category: "google",
    guide: {
      en: "{pn} <message>  |  reply to an image with {pn} <question>",
    },
  },

  onStart: async ({ api, args, event }) => {
    const prompt = args.join(" ").trim();
    const imageUrl = getImageUrl(event);

    // কোনো নতুন prompt বা ছবি না থাকলে কিছু করবে না
    if (!prompt && !imageUrl) {
      return api.sendMessage(
        "Please provide a prompt, e.g. -gemini hello",
        event.threadID,
        event.messageID,
      );
    }

    try {
      const base = await baseApiUrl();
      const question = prompt || "Describe this image";
      let url = `${base}/gemini?q=${encodeURIComponent(question)}`;
      if (imageUrl) {
        url += `&url=${encodeURIComponent(imageUrl)}`;
      }

      const response = await axios.get(url, { timeout: 60000 });
      const answer = extractAnswer(response.data);

      if (!answer) {
        return api.sendMessage(
          "❌ Gemini থেকে উত্তর পাওয়া যায়নি।",
          event.threadID,
          event.messageID,
        );
      }

      return api.sendMessage(answer, event.threadID, event.messageID);
    } catch (error) {
      console.error("Gemini Error:", error.message);
      return api.sendMessage(
        `❌ Sorry, there was an error: ${error.message}`,
        event.threadID,
        event.messageID,
      );
    }
  },
};