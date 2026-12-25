const { getStreamFromURL } = global.utils;

// ---------- helpers (kurumi-fca compatible) ----------

// Error object from kurumi-fca is often { error, originalError } (no .message)
function errText(e) {
  if (!e) return "Unknown error";
  if (typeof e === "string") return e;
  return e.error || e.message || e.originalError || JSON.stringify(e);
}

// Generate AI themes: kurumi-fca uses api.metaTheme, other FCAs use api.createThemeAI
async function generateThemes(api, prompt, numThemes) {
  if (typeof api.metaTheme === "function") {
    const res = await api.metaTheme(prompt, { numThemes });
    return Array.isArray(res?.themes) ? res.themes : (res ? [res] : []);
  }
  if (typeof api.createThemeAI === "function") {
    const res = await api.createThemeAI(prompt);
    return Array.isArray(res) ? res : (res ? [res] : []);
  }
  throw new Error("Your FCA has no AI theme function (metaTheme / createThemeAI)");
}

// Turn any theme object shape into { id, label, images[] }
function normalizeTheme(t) {
  const pick = (o) => (!o ? null : typeof o === "string" ? o : o.uri || o.url || null);

  const id = t.themeId || t.id;
  const gradient = t.colors?.gradient || t.gradient_colors;
  const label =
    t.name ||
    t.accessibility_label ||
    (Array.isArray(gradient) && gradient.length ? gradient.join(" → ") : null) ||
    t.primary_color ||
    "AI Generated";

  const images = [];
  const bg = t.backgroundImage || t.images?.background || pick(t.background_asset?.image);
  if (bg) images.push(bg);
  if (!images.length) {
    const light = pick(t.preview_image_urls?.light_mode);
    const dark = pick(t.preview_image_urls?.dark_mode);
    if (light) images.push(light);
    if (dark && dark !== light) images.push(dark);
  }
  if (!images.length) {
    const alt = (t.alternativeThemes || t.alternative_themes || [])
      .map((a) => a.backgroundImage || pick(a.background_asset?.image))
      .find(Boolean);
    if (alt) images.push(alt);
  }
  if (!images.length) {
    const icon = t.iconImage || pick(t.icon_asset?.image);
    if (icon) images.push(icon);
  }
  return { id, label, images };
}

// Apply theme: setThreadTheme (MQTT, works for AI themes) -> fallback changeThreadColor
async function applyTheme(api, themeId, threadID) {
  if (typeof api.setThreadTheme === "function") {
    try {
      await api.setThreadTheme(threadID, String(themeId));
      return;
    } catch (e) {
      console.error("setThreadTheme failed, falling back:", errText(e));
    }
  }
  await api.changeThreadColor(String(themeId), threadID);
}

// Theme details by ID: getThreadTheme (kurumi-fca) or fetchThemeData (others)
async function getThemeDetails(api, themeId) {
  if (typeof api.getThreadTheme === "function") return api.getThreadTheme(themeId);
  if (typeof api.fetchThemeData === "function") return api.fetchThemeData(themeId);
  return null;
}

module.exports = {
  config: {
    name: "theme",
    aliases: ["aitheme", "changetheme"],
    version: "2.1",
    author: "N1SA9",
    countDown: 5,
    role: 1,
    description: {
      vi: "Tạo và áp dụng chủ đề AI cho nhóm chat với xem trước hình ảnh",
      en: "Create and apply AI themes for chat group with image previews"
    },
    category: "box chat",
    guide: {
      vi: "   {pn}: Xem chủ đề hiện tại của nhóm"
        + "\n   {pn} <mô tả>: Tạo chủ đề AI và xem xem trước với hình ảnh"
        + "\n   {pn} apply <ID>: Áp dụng chủ đề bằng ID"
        + "\n   Ví dụ: {pn} ocean sunset with purple and pink colors"
        + "\n   Sau đó trả lời tin nhắn với số để chọn chủ đề",
      en: "   {pn}: View current group theme"
        + "\n   {pn} <description>: Create AI theme and preview with images"
        + "\n   {pn} apply <ID>: Apply theme by ID"
        + "\n   Example: {pn} ocean sunset with purple and pink colors"
        + "\n   Then reply to the message with a number to select theme"
    }
  },

  langs: {
    vi: {
      missingPrompt: "!: Vui lòng nhập mô tả cho chủ đề AI hoặc ID chủ đề để áp dụng\n\nVí dụ:\n• {pn} ocean sunset colors\n• {pn} apply 739785333579430",
      generating: "🎨: Đang tạo chủ đề AI, vui lòng chờ...",
      preview: "✨: Đã tạo %1 chủ đề AI!\n\nMô tả: %2\n\n%3\n\n> Trả lời tin nhắn này với số (1-%1) để áp dụng chủ đề",
      themeInfo: "%1. ID: %2\n   Màu gradient: %3\n   Phong cách: AI Generated",
      applying: "🎨: Đang áp dụng chủ đề...",
      applied: "✓: Đã áp dụng chủ đề thành công!",
      error: "×: Đã xảy ra lỗi:\n%1",
      applyError: "×: Đã xảy ra lỗi khi áp dụng chủ đề:\n%1",
      noThemes: "!: Không thể tạo chủ đề với mô tả này, vui lòng thử mô tả khác",
      invalidSelection: "!: Vui lòng nhập số từ 1 đến %1",
      notAuthor: "!: Chỉ người tạo yêu cầu mới có thể chọn chủ đề",
      missingThemeId: "!: Vui lòng nhập ID chủ đề\nVí dụ: {pn} apply 739785333579430",
      applyingById: "🎨: Đang áp dụng chủ đề ID: %1...",
      appliedById: "✓: Đã áp dụng chủ đề ID: %1 thành công!",
      currentTheme: "🎨: Chủ đề hiện tại của nhóm:\n\n📌 Theme ID: %1\n🎨 Màu sắc: %2\n\n> Sử dụng {pn} apply <ID> để thay đổi chủ đề",
      fetchingCurrent: "🔍: Đang lấy thông tin chủ đề hiện tại...",
      noCurrentTheme: "ℹ️: Nhóm này đang dùng chủ đề mặc định",
      showingPreviews: "🖼️: Đang hiển thị xem trước chủ đề (Sáng & Tối)...",
      previousTheme: "📋: Chủ đề trước đó:\n📌 Theme ID: %1\n🎨 Màu sắc: %2"
    },
    en: {
      missingPrompt: "!: Enter a description for AI theme or theme ID to apply\n\nExamples:\n• {pn} ocean sunset colors\n• {pn} apply 739785333579430",
      generating: "Please wait...",
      preview: "✨: Generated %1 AI theme(s)!\n\nDescription: %2\n\n%3\n\n> Reply to this message with a number (1-%1) to apply the theme",
      themeInfo: "%1. ID: %2\n   Gradient Color: %3\n   Style: AI Generated",
      applying: ": Applying theme...",
      applied: "✓: Theme applied !",
      error: "×: An error occurred:\n%1",
      applyError: "×: An error occurred while applying theme:\n%1",
      noThemes: "!: Unable to create theme with this description, please try another description",
      invalidSelection: "!: Enter a number from 1 to %1",
      notAuthor: "!: Only the person who requested can select the theme",
      missingThemeId: "!: Enter theme ID\nExample: {pn} apply 739785333579430",
      applyingById: ": Applying theme ID: %1...",
      appliedById: "✓: applied theme ID: %1!",
      currentTheme: "🎨: Current group theme:\n\n📌 Theme ID: %1\n🎨 Color: %2\n\n> Use {pn} apply <ID> to change theme",
      fetchingCurrent: "🔍: Fetching current theme information...",
      noCurrentTheme: "ℹ️: This group is using the default theme",
      showingPreviews: "🖼️: Showing theme previews...",
      previousTheme: "📋: Previous theme:\n📌 Theme ID: %1\n🎨 Color: %2"
    }
  },

  onStart: async function ({ args, message, event, api, getLang, commandName }) {
    const command = args[0];

    // ---- theme id ----
    if (command === "id") {
      try {
        const threadInfo = await api.getThreadInfo(event.threadID);
        const themeId = threadInfo?.threadTheme?.id || threadInfo?.color || "Unknown";
        return message.reply(`~_~: Current Theme ID: ${themeId}`);
      } catch (error) {
        return message.reply(getLang("error", errText(error)));
      }
    }

    // ---- theme apply <ID> ----
    if (command === "apply" || command === "set") {
      const themeId = args[1];
      if (!themeId) return message.reply(getLang("missingThemeId"));

      try {
        message.reply(getLang("applyingById", themeId));
        await applyTheme(api, themeId, event.threadID);
        return message.reply(getLang("appliedById", themeId));
      } catch (error) {
        return message.reply(getLang("applyError", errText(error)));
      }
    }

    const prompt = args.join(" ");

    // ---- theme (show current) ----
    if (!prompt) {
      try {
        message.reply(getLang("fetchingCurrent"));

        const threadInfo = await api.getThreadInfo(event.threadID);
        const theme = threadInfo.threadTheme;
        if (!theme) return message.reply(getLang("noCurrentTheme"));

        const themeId = theme.id || theme.theme_fbid || "Unknown";
        let colorInfo = threadInfo.color || theme.accessibility_label || "Unknown";
        const attachments = [];

        try {
          const data = await getThemeDetails(api, themeId);
          if (data) {
            if (data.name) colorInfo = data.name;
            const bg = typeof data.backgroundImage === "string"
              ? data.backgroundImage
              : data.backgroundImage?.uri || data.backgroundImage?.url;
            if (bg) {
              try {
                const stream = await getStreamFromURL(bg, "current_theme_preview.png");
                if (stream) attachments.push(stream);
              } catch (e) {
                console.error("Failed to download current theme preview:", errText(e));
              }
            }
          }
        } catch (err) {
          console.error("Failed to fetch theme details:", errText(err));
        }

        const body = attachments.length
          ? getLang("currentTheme", themeId, colorInfo) + "\n\n" + getLang("showingPreviews")
          : getLang("currentTheme", themeId, colorInfo);

        try {
          return await message.reply({ body, attachment: attachments.length ? attachments : undefined });
        } catch (e) {
          return message.reply(getLang("currentTheme", themeId, colorInfo));
        }
      } catch (error) {
        return message.reply(getLang("error", errText(error)));
      }
    }

    // ---- theme <prompt> (generate AI themes) ----
    try {
      message.reply(getLang("generating"));

      const rawThemes = await generateThemes(api, prompt, 3);
      const themes = rawThemes.map(normalizeTheme).filter((t) => t.id);

      if (!themes.length) return message.reply(getLang("noThemes"));

      let themeList = "";
      const attachments = [];

      for (let i = 0; i < themes.length; i++) {
        const t = themes[i];
        themeList += getLang("themeInfo", i + 1, t.id, t.label) + "\n\n";

        for (let j = 0; j < t.images.length; j++) {
          try {
            const stream = await getStreamFromURL(t.images[j], `theme_${i + 1}_${j + 1}.png`);
            if (stream) attachments.push(stream);
          } catch (err) {
            console.error(`Failed to download theme preview: ${t.images[j]}`, errText(err));
          }
        }
      }

      const replyMessage = getLang("preview", themes.length, prompt, themeList.trim());
      const replyData = {
        commandName,
        author: event.senderID,
        themes: themes.map((t) => ({ id: t.id, label: t.label })),
        prompt
      };

      message.reply(
        { body: replyMessage, attachment: attachments.length ? attachments : undefined },
        (err, info) => {
          if (err) {
            // retry without images
            return message.reply(replyMessage, (retryErr, retryInfo) => {
              if (retryErr) return;
              global.KuRuMiV3.onReply.set(retryInfo.messageID, { ...replyData, messageID: retryInfo.messageID });
            });
          }
          global.KuRuMiV3.onReply.set(info.messageID, { ...replyData, messageID: info.messageID });
        }
      );
    } catch (error) {
      message.reply(getLang("error", errText(error)));
    }
  },

  onReply: async function ({ message, Reply, event, api, getLang }) {
    const { author, themes, messageID } = Reply;

    if (event.senderID !== author) return message.reply(getLang("notAuthor"));

    const selection = parseInt((event.body || "").trim());
    if (isNaN(selection) || selection < 1 || selection > themes.length) {
      return message.reply(getLang("invalidSelection", themes.length));
    }

    const selectedTheme = themes[selection - 1];

    try {
      let currentThemeId = "Default";
      let currentColor = "Default";
      try {
        const threadInfo = await api.getThreadInfo(event.threadID);
        const cur = threadInfo.threadTheme;
        currentThemeId = cur?.id || cur?.theme_fbid || "Default";
        currentColor = threadInfo.color || cur?.accessibility_label || "Default";
      } catch (e) { /* not critical */ }

      message.reply(getLang("applying"));
      await applyTheme(api, selectedTheme.id, event.threadID);

      message.reply(getLang("applied") + "\n\n" + getLang("previousTheme", currentThemeId, currentColor));
      try { api.unsendMessage(messageID); } catch (e) { /* ignore */ }
    } catch (error) {
      message.reply(getLang("applyError", errText(error)));
    }
  }
};
