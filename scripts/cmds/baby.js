const axios = require('axios');

const APIS = "https://raw.githubusercontent.com/aryannix/stuffs/master/raw/apis.json";
let cachedBase = null;

async function baseApiUrl() {
    if (cachedBase) return cachedBase;
    const { data } = await axios.get(APIS, { timeout: 15000 });
    if (!data || typeof data.api !== "string" || !data.api.trim()) {
        throw new Error("Invalid JSON format or missing 'api' field in GitHub.");
    }
    cachedBase = data.api.trim().replace(/\/+$/, "");
    return cachedBase;
}

async function callApi(endpoint, params = {}) {
    const base = await baseApiUrl();
    const { data } = await axios.get(`${base}${endpoint}`, { params, timeout: 20000 });
    return data;
}

module.exports.config = {
    name: "bby",
    aliases: ["baby", "jan", "suna", "kurumi"],
    version: "1.1.3",
    author: "N1SA9",
    countDown: 0,
    role: 0,
    description: "update simsim api by Aryan Mugdho",
    category: "CHARTING",
    guide: {
        en: "{pn} [anyMessage] OR\nteach [YourMessage] - [Reply1], [Reply2], [Reply3]... OR\nteach react [YourMessage] - [react1], [react2], [react3]... OR\nteach sticker - [Reply1], [Reply2]... OR\nteach picture - [Reply1], [Reply2]... OR\nteach video - [Reply1], [Reply2]... OR\nteach voice - [Reply1], [Reply2]... OR\nedit [YourMessage] - [OldReply] - [NewReply] OR\nmsg [YourMessage] OR\nlist OR \nlist all"
    }
};

const nix = ["baby", "bby", "bot", "jan", "babu", "janu", "kurumi"];

const randomMessage = [
    "babu khuda lagse🥺",
    "Hop beda😾,Boss বল boss😼",
    "আমাকে ডাকলে ,আমি কিন্তূ কিস করে দেবো😘 ",
    "🐒🐒🐒",
    "bye",
    "naw amr boss k message daw m.me/nisan4x.5g",
    "mb ney bye",
    "meww",
    "গোলাপ ফুল এর জায়গায় আমি দিলাম তোমায় মেসেজ",
    "বলো কি বলবা, সবার সামনে বলবা নাকি?🤭🤏",
    "𝗜 𝗹𝗼𝘃𝗲 𝘆𝗼𝘂__😘😘",
    "𝗜 𝗵𝗮𝘁𝗲 𝘆𝗼𝘂__😏😏",
    "গোসল করে আসো যাও😑😩",
    "অ্যাসলামওয়ালিকুম",
    "কেমন আসো",
    "বলেন sir__😌",
    "বলেন ম্যাডাম__😌",
    "আমি অন্যের জিনিসের সাথে কথা বলি না__😏ওকে",
    "🙂🙂🙂",
    "এটায় দেখার বাকি সিলো_🙂🙂🙂",
    "𝗕𝗯𝘆 𝗯𝗼𝗹𝗹𝗮 𝗽𝗮𝗽 𝗵𝗼𝗶𝗯𝗼 😒😒",
    "𝗧𝗮𝗿𝗽𝗼𝗿 𝗯𝗼𝗹𝗼_🙂",
    "𝗕𝗲𝘀𝗵𝗶 𝗱𝗮𝗸𝗹𝗲 𝗮𝗺𝗺𝘂 𝗯𝗼𝗸𝗮 𝗱𝗲𝗯𝗮 𝘁𝗼__🥺",
    "𝗕𝗯𝘆 না জানু, বল 😌",
    "বেশি bby Bbby করলে leave নিবো কিন্তু 😒😒",
    "__বেশি বেবি বললে কামুর দিমু 🤭🤭",
    "𝙏𝙪𝙢𝙖𝙧 𝙜𝙛 𝙣𝙖𝙞, 𝙩𝙖𝙮 𝙖𝙢𝙠 𝙙𝙖𝙠𝙨𝙤? 😂😂😂",
    "bolo baby😒",
    "তোর কথা তোর বাড়ি কেউ শুনে না ,তো আমি কোনো শুনবো ?🤔😂",
    "আমি তো অন্ধ কিছু দেখি না🐸 😎",
    "আম গাছে আম নাই ঢিল কেন মারো, তোমার সাথে প্রেম নাই বেবি কেন ডাকো 😒🫣",
    "𝗼𝗶𝗶 ঘুমানোর আগে.! তোমার মনটা কথায় রেখে ঘুমাও.!🤔_নাহ মানে চুরি করতাম 😞😘",
    "𝗕𝗯𝘆 না বলে 𝗕𝗼𝘄 বলো 😘",
    "দূরে যা, তোর কোনো কাজ নাই, শুধু 𝗯𝗯𝘆 𝗯𝗯𝘆 করিস  😉😋🤣",
    "এই এই তোর পরীক্ষা কবে? শুধু 𝗕𝗯𝘆 𝗯𝗯𝘆 করিস 😾",
    "তোরা যে হারে 𝗕𝗯𝘆 ডাকছিস আমি তো সত্যি বাচ্চা হয়ে যাবো_☹😑",
    "আজব তো__😒",
    "আমাকে ডেকো না,আমি ব্যাস্ত আসি🙆🏻‍♀",
    "𝗕𝗯𝘆 বললে চাকরি থাকবে না",
    "𝗕𝗯𝘆 𝗕𝗯𝘆 না করে আমার বস মানে, N1SA9 ,N1SA9 ও তো করতে পারো😑?",
    "আমার সোনার বাংলা, তারপরে লাইন কি? 🙈",
    "🍺 এই নাও জুস খাও..!𝗕𝗯𝘆 বলতে বলতে হাপায় গেছো না 🥲",
    "হটাৎ আমাকে মনে পড়লো 🙄",
    "𝗕𝗯𝘆 বলে অসম্মান করচ্ছিছ,😰😿",
    "𝗔𝘀𝘀𝗮𝗹𝗮𝗺𝘂𝗹𝗮𝗶𝗸𝘂𝗺 🐤🐤",
    "আমি তোমার সিনিয়র আপু ওকে 😼সম্মান দেও🙁",
    "খাওয়া দাওয়া করসো 🙄",
    "এত কাছেও এসো না,প্রেম এ পরে যাবো তো 🙈",
    "আরে আমি মজা করার mood এ নাই😒",
    "𝗛𝗲𝘆 𝗛𝗮𝗻𝗱𝘀𝗼𝗺𝗲 বলো 😁😁",
    "আরে Bolo আমার জান, কেমন আসো? 😚",
    "একটা BF খুঁজে দাও 😿",
    "ফ্রেন্ড রিকোয়েস্ট দিলে ৫ টাকা দিবো 😗",
    "oi mama ar dakis na pilis 😿",
    "🐤🐤",
    "__ভালো হয়ে  যাও 😑😒",
    "এমবি কিনে দাও না_🥺🥺",
    "ওই মামা_আর ডাকিস না প্লিজ",
    "৩২ তারিখ আমার বিয়ে 🐤",
    "হা বলো😒,কি করতে পারি😐😑?",
    "বলো ফুলটুশি_😘",
    "amr JaNu lagbe,Tumi ki single aso?",
    "আমাকে না দেকে একটু পড়তেও বসতে তো পারো 🥺🥺",
    "তোর বিয়ে হয় নি 𝗕𝗯𝘆 হইলো কিভাবে,,🙄",
    "আজ একটা ফোন নাই বলে রিপ্লাই দিতে পারলাম না_🙄",
    "চৌধুরী সাহেব আমি গরিব হতে পারি😾🤭 -কিন্তু বড়লোক না🥹 😫",
    "আমি অন্যের জিনিসের সাথে কথা বলি না__😏ওকে",
    "বলো কি বলবা, সবার সামনে বলবা নাকি?🤭🤏",
    "ভুলে জাও আমাকে 😞😞",
    "দেখা হলে কাঠগোলাপ দিও..🤗",
    "শুনবো না😼 তুমি আমাকে প্রেম করাই দাও নি🥺 পচা তুমি🥺",
    "আগে একটা গান বলো, ☹ নাহলে কথা বলবো না 🥺",
    "বলো কি করতে পারি তোমার জন্য 😚",
    "কথা দেও আমাকে পটাবা...!! 😌",
    "বার বার Disturb করেছিস কোনো 😾, আমার জানু এর সাথে ব্যাস্ত আসি 😋",
    "আমাকে না দেকে একটু পড়তে বসতেও তো পারো 🥺🥺",
    "বার বার ডাকলে মাথা গরম হয় কিন্তু 😑😒",
    "ওই তুমি single না?🫵🤨 😑😒",
    "বলো জানু 😒",
    "Meow🐤",
    "আর কত বার ডাকবা ,শুনছি তো 🤷🏻‍♀",
    "কি হলো, মিস টিস করচ্ছো নাকি 🤣",
    "Bolo Babu, তুমি কি আমাকে ভালোবাসো? 🙈",
    "আজকে আমার mন ভালো নেই 🙉",
    "আমি হাজারো মশার Crush😓",
    "প্রেম করার বয়সে লেখাপড়া করতেছি, রেজাল্ট তো খা/রা'প হবেই.!🙂",
    "আমার ইয়ারফোন চু'রি হয়ে গিয়েছে!! কিন্তু চোর'কে গা-লি দিলে আমার বন্ধু রেগে যায়!'🙂",
    "ছেলেদের প্রতি আমার এক আকাশ পরিমান শরম🥹🫣",
    "__ফ্রী ফে'সবুক চালাই কা'রন ছেলেদের মুখ দেখা হারাম 😌",
    "মন সুন্দর বানাও মুখের জন্য তো 'Snapchat' আছেই! 🌚",
];

const ATTACHMENT_ENDPOINTS = {
    sticker: "sticker",
    photo: "picture",
    animated_image: "picture",
    video: "video",
    audio: "voice"
};

const TEACH_TYPES = ["sticker", "picture", "video", "voice"];

function withNotice(data, text) {
    if (data && data.updateMsg) return `${text}\n\n${data.updateMsg}`;
    return text;
}

function sendReplyable(api, event, text) {
    return api.sendMessage(text, event.threadID, (error, info) => {
        if (info) {
            global.KuRuMiV3.onReply.set(info.messageID, {
                commandName: module.exports.config.name,
                type: "reply",
                messageID: info.messageID,
                author: event.senderID
            });
        }
    }, event.messageID);
}

function getAttachmentEndpoint(attachments) {
    if (!attachments || attachments.length === 0) return null;
    return ATTACHMENT_ENDPOINTS[attachments[0]?.type] || null;
}

async function sendAttachmentReply(api, event, attachments) {
    const endpoint = getAttachmentEndpoint(attachments);
    if (!endpoint) return false;
    const data = await callApi(`/baby/${endpoint}`, { senderID: event.senderID, font: 1 });
    await sendReplyable(api, event, withNotice(data, data.reply || "No response."));
    return true;
}

function splitFirstDash(str) {
    const idx = str.indexOf("-");
    if (idx === -1) return [str.trim(), ""];
    return [str.slice(0, idx).trim(), str.slice(idx + 1).trim()];
}

async function getTeacherName(usersData, uid) {
    try {
        return (await usersData.getName(uid)) || "Unknown";
    } catch (_) {
        return "Unknown";
    }
}

module.exports.onStart = async ({ api, event, args, usersData }) => {
    try {
        const input = args.join(" ").toLowerCase();
        const uid = event.senderID;

        if (!args[0]) {
            if (event.attachments && event.attachments.length > 0) {
                const handled = await sendAttachmentReply(api, event, event.attachments);
                if (handled) return;
            }
            const ran = ["Bolo baby", "hum", "type help baby", "type !baby hi"];
            return sendReplyable(api, event, ran[Math.floor(Math.random() * ran.length)]);
        }

        if (args[0] === 'list') {
            const data = await callApi('/baby', { list: 'all' });
            if (args[1] === 'all') {
                const limit = parseInt(args[2]) || 100;
                const limited = data?.teacher?.teacherList?.slice(0, limit) || [];
                const teachers = await Promise.all(limited.map(async (item) => {
                    const number = Object.keys(item)[0];
                    const value = item[number];
                    const name = await usersData.getName(number).catch(() => number) || number;
                    return { name, value };
                }));
                teachers.sort((a, b) => b.value - a.value);
                const output = teachers.map((t, i) => `${i + 1}/ ${t.name}: ${t.value}`).join('\n');
                return sendReplyable(api, event, withNotice(data, `Total Teach = ${data.length}\n👑 | List of Teachers of baby\n${output}`));
            }
            return sendReplyable(api, event, withNotice(data, `❇️ | Total Teach = ${data.length || "api off"}\n♻️ | Total Response = ${data.responseLength || "api off"}`));
        }

        if (args[0] === 'msg') {
            const key = input.replace(/^msg\s*/, "").trim();
            if (!key) return sendReplyable(api, event, '❌ | Invalid format! Use: msg [YourMessage]');
            const data = await callApi('/baby', { list: key });
            return sendReplyable(api, event, withNotice(data, `Message ${key} = ${data.data}`));
        }

        if (args[0] === 'edit') {
            const parts = input.replace(/^edit\s*/, "").split(/\s*-\s*/);
            const editKey = parts[0]?.trim();
            const oldReply = parts[1]?.trim();
            const newReply = parts[2]?.trim();
            if (!editKey || !oldReply || !newReply) {
                return sendReplyable(api, event, '❌ | Invalid format! Use: edit [YourMessage] - [OldReply] - [NewReply]');
            }
            const data = await callApi('/baby', { edit: editKey, oldReply, replace: newReply, senderID: uid });
            return sendReplyable(api, event, withNotice(data, `${data.message}`));
        }

        if (args[0] === 'teach' && TEACH_TYPES.includes(args[1])) {
            const type = args[1];
            const rest = input.replace(new RegExp(`^teach\\s+${type}\\s*`), "").replace(/^-\s*/, "").trim();
            if (!rest) return sendReplyable(api, event, `❌ | Invalid format! Use: teach ${type} - [Reply1], [Reply2]...`);
            const data = await callApi(`/baby/${type}`, { teach: 1, reply: rest, senderID: uid });
            return sendReplyable(api, event, withNotice(data, `✅ ${data.message}`));
        }

        if (args[0] === 'teach' && args[1] === 'amar') {
            const [left, reply] = splitFirstDash(input.replace(/^teach\s+amar\s*/, ""));
            if (!left || !reply || reply.length < 2) return sendReplyable(api, event, '❌ | Invalid format!');
            const data = await callApi('/baby', { teach: left, senderID: uid, reply, key: 'intro' });
            return sendReplyable(api, event, withNotice(data, `✅ Replies added ${data.message}`));
        }

        if (args[0] === 'teach' && args[1] === 'react') {
            const [left, react] = splitFirstDash(input.replace(/^teach\s+react\s*/, ""));
            if (!left || !react || react.length < 2) return sendReplyable(api, event, '❌ | Invalid format!');
            const data = await callApi('/baby', { teach: left, react });
            return sendReplyable(api, event, withNotice(data, `✅ ${data.message}`));
        }

        if (args[0] === 'teach') {
            const [left, reply] = splitFirstDash(input.replace(/^teach\s*/, ""));
            if (!left || !reply || reply.length < 2) return sendReplyable(api, event, '❌ | Invalid format!');
            const data = await callApi('/baby', { teach: left, reply, senderID: uid, threadID: event.threadID });
            const teacherName = await getTeacherName(usersData, uid);
            return sendReplyable(api, event, withNotice(data, `✅ Replies added ${data.message}\nTeacher: ${teacherName}\nTeachs: ${data.teachs || 0}`));
        }

        if (/amar name ki|amr nam ki|amar nam ki|amr name ki|whats my name/.test(input)) {
            const data = await callApi('/baby', { text: 'amar name ki', senderID: uid, key: 'intro' });
            return sendReplyable(api, event, withNotice(data, data.reply || "No response."));
        }

        const data = await callApi('/baby', { text: input, senderID: uid, font: 1 });
        return sendReplyable(api, event, withNotice(data, data.reply || "No response."));
    } catch (e) {
        console.log(e);
        return sendReplyable(api, event, `Error: ${e.message}`);
    }
};

module.exports.onReply = async ({ api, event }) => {
    try {
        if (event.type !== "message_reply") return;

        if (event.attachments && event.attachments.length > 0) {
            const handled = await sendAttachmentReply(api, event, event.attachments);
            if (handled) return;
        }

        const body = event.body?.toLowerCase() || "";
        if (!body.trim()) return;

        const data = await callApi('/baby', { text: body, senderID: event.senderID, font: 1 });
        await sendReplyable(api, event, withNotice(data, data.reply || "No response."));
    } catch (err) {
        return sendReplyable(api, event, `Error: ${err.message}`);
    }
};

module.exports.onChat = async ({ api, event }) => {
    try {
        const body = event.body ? event.body.toLowerCase().trim() : "";
        const trigger = nix.find(t => body === t || body.startsWith(`${t} `));
        if (!trigger) return;

        const reactions = ["😹", "😉", "🥰", "😜", "💜"];
        const randomReact = reactions[Math.floor(Math.random() * reactions.length)];
        api.setMessageReaction(randomReact, event.messageID, () => {}, true);  // bot react
        api.setMessageReaction(randomReact, event.messageID, () => {}, false); // user react
        api.sendTypingIndicator(true, event.threadID);

        if (event.attachments && event.attachments.length > 0) {
            const handled = await sendAttachmentReply(api, event, event.attachments);
            if (handled) return;
        }

        const arr = body.slice(trigger.length).trim();

        if (!arr) {
            return await sendReplyable(api, event, randomMessage[Math.floor(Math.random() * randomMessage.length)]);
        }

        const data = await callApi('/baby', { text: arr, senderID: event.senderID, font: 1 });
        return await sendReplyable(api, event, withNotice(data, data.reply || "No response."));
    } catch (err) {
        return sendReplyable(api, event, `Error: ${err.message}`);
    }
};