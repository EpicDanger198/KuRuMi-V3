const axios = require('axios');
const yts = require("yt-search");

let _cachedBaseApiUrl = null;
const baseApiUrl = async () => {
    if (_cachedBaseApiUrl) return _cachedBaseApiUrl;
    const base = await axios.get(
        `https://raw.githubusercontent.com/Mostakim0978/D1PT0/refs/heads/main/baseApiUrl.json`
    );
    return (_cachedBaseApiUrl = base.data.api);
};

async function getStreamFromURL(url, pathName) {
    try {
        const response = await axios.get(url, {
            responseType: "stream"
        });
        response.data.path = pathName;
        return response.data;
    } catch (err) {
        throw err;
    }
}

global.utils = {
    ...global.utils,
    getStreamFromURL: global.utils.getStreamFromURL || getStreamFromURL
};

function getVideoID(url) {
    const checkurl = /^(?:https?:\/\/)?(?:m\.|www\.)?(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))((\w|-){11})(?:\S+)?$/;
    const match = url.match(checkurl);
    return match ? match[1] : null;
}

const config = {
    name: "video2",
    author: "Mesbah Saxx",
    credits: "Mesbah Saxx",
    version: "1.0.0",
    role: 0,
    description: "",
    usePrefix: true,
    prfix: true,
    category: "media",
    commandCategory: "media",
    cooldowns: 5,
    countDown: 5,
};

async function onStart({ api, args, event }) {
    let searchMessage;
    try {
        let videoID;
        const url = args[0];

        if (url && (url.includes("youtube.com") || url.includes("youtu.be"))) {
            videoID = getVideoID(url);
            if (!videoID) {
                return api.sendMessage("Invalid YouTube URL.", event.threadID, event.messageID);
            }
        } else {
            const songName = args.join(" ").trim();
            if (!songName)
                return api.sendMessage("Provide a YouTube URL or song name.", event.threadID, event.messageID);

            searchMessage = await api.sendMessage(`Searching song "${songName}"... `, event.threadID);
            const r = await yts(songName);
            const videos = (r.videos || []).slice(0, 50);
            const videoData = videos[Math.floor(Math.random() * videos.length)];
            if (!videoData) {
                await api.unsendMessage(searchMessage.messageID);
                return api.sendMessage("No matching videos found.", event.threadID, event.messageID);
            }
            videoID = videoData.videoId;
        }

        const { data: { title, quality, downloadLink } } = await axios.get(`${await baseApiUrl()}/ytDl3?link=${videoID}&format=mp4`);

        if (searchMessage)
            await api.unsendMessage(searchMessage.messageID);
        
        const o = '.php';
        const shortenedLink = (await axios.get(`https://tinyurl.com/api-create${o}?url=${encodeURIComponent(downloadLink)}`)).data;

        await api.sendMessage({
            body: `🔖 - 𝚃𝚒𝚝𝚕𝚎: ${title}\n✨ - 𝚀𝚞𝚊𝚕𝚒𝚝𝚢: ${quality}\n\n📥 - 𝙳𝚘𝚠𝚗𝚕𝚘𝚊𝚍 𝙻𝚒𝚗𝚔: ${shortenedLink}`,
            attachment: await global.utils.getStreamFromURL(downloadLink, title+'.mp4')
        }, event.threadID, event.messageID);
    } catch (e) {
        api.sendMessage(e.message || "An error occurred.", event.threadID, event.messageID);
    }
}

module.exports = {
    config,
    onStart,
    run: onStart
};
