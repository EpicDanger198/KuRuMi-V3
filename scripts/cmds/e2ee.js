module.exports = {
    config: {
        name: "e2ee",
        version: "1.0",
        author: "N1SA9",
        countDown: 5,
        role: 0,
        description: {
            en: "Test end-to-end encrypted (E2EE) messaging"
        },
        category: "system",
        guide: {
            en: "{pn} — send an E2EE test message with interactive reply"
        }
    },

    langs: {
        en: {
            notE2EE: "⚠️ This command only works in E2EE (end-to-end encrypted) chats.",
            testMsg: "🔒 E2EE Test\n━━━━━━━━━━━━━━━━\nThe active adapter marked this conversation as end-to-end encrypted.\n\nReply with a number:\n1️⃣  1 — Ping test\n2️⃣  2 — Thread info",
            reply1: "✅ Pong! E2EE bridge is working perfectly.",
            reply2: "📋 E2EE Thread Info\n━━━━━━━━━━━━━━━━\n• Thread: {threadID}\n• Encrypted: ✅ Adapter-confirmed",
            replyOther: "❓ Unknown option. Reply with 1 or 2."
        }
    },

    onStart: async function ({ message, event, getLang }) {
        if (!event.isE2EE) {
            return message.reply(getLang("notE2EE"));
        }

        if (!global.KuRuMiV3?.onReply)
            return message.reply("❌ Reply handler is unavailable in this bot runtime.");

        const sentInfo = await message.reply(getLang("testMsg"));
        if (sentInfo && sentInfo.messageID) {
            global.KuRuMiV3.onReply.set(sentInfo.messageID, {
                commandName: "e2ee",
                messageID: sentInfo.messageID,
                author: event.senderID,
                threadID: event.threadID
            });
        }
    },

    onReply: async function ({ message, event, Reply, getLang }) {
        if (!Reply || String(Reply.author) !== String(event.senderID)) {
            return message.reply("❌ Only the person who started this test can reply.");
        }

        const choice = (event.body || "").trim();

        if (choice === "1") {
            return message.reply(getLang("reply1"));
        } else if (choice === "2") {
            return message.reply(getLang("reply2").replace("{threadID}", event.threadID));
        } else {
            return message.reply(getLang("replyOther"));
        }
    }
};