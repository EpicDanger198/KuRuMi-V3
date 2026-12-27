const axios = require("axios");

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-helium";
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-6";

function getAIProvider() {
	if (process.env.ANTHROPIC_API_KEY)
		return "anthropic";
	if (process.env.GEMINI_API_KEY)
		return "gemini";
	return null;
}

async function generateGeminiText({ systemInstruction, prompt, maxOutputTokens, responseMimeType }) {
	const apiKey = process.env.GEMINI_API_KEY;
	if (!apiKey) {
		const error = new Error("GEMINI_API_KEY is not configured");
		error.code = "NO_AI_API_KEY";
		throw error;
	}

	const generationConfig = {
		temperature: 0.2,
		maxOutputTokens: maxOutputTokens || 1800
	};
	if (responseMimeType)
		generationConfig.responseMimeType = responseMimeType;

	const response = await axios.post(
		`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
		{
			systemInstruction: { parts: [{ text: systemInstruction }] },
			contents: [{ role: "user", parts: [{ text: prompt }] }],
			generationConfig
		},
		{
			headers: { "x-goog-api-key": apiKey },
			timeout: 60000
		}
	);

	const text = response.data.candidates?.[0]?.content?.parts
		?.map(part => part.text || "")
		.join("")
		.trim();
	if (!text) {
		const error = new Error("Gemini did not return a text response");
		error.code = "EMPTY_GEMINI_RESPONSE";
		throw error;
	}
	return text;
}

async function generateAnthropicText({ systemInstruction, prompt, maxOutputTokens }) {
	const apiKey = process.env.ANTHROPIC_API_KEY;
	if (!apiKey) {
		const error = new Error("ANTHROPIC_API_KEY is not configured");
		error.code = "NO_AI_API_KEY";
		throw error;
	}

	const response = await axios.post(
		"https://api.anthropic.com/v1/messages",
		{
			model: ANTHROPIC_MODEL,
			max_tokens: maxOutputTokens || 1800,
			system: systemInstruction,
			messages: [{ role: "user", content: prompt }]
		},
		{
			headers: {
				"x-api-key": apiKey,
				"anthropic-version": "2023-06-01",
				"content-type": "application/json"
			},
			timeout: 60000
		}
	);

	const text = response.data.content
		?.filter(block => block.type === "text")
		.map(block => block.text || "")
		.join("")
		.trim();
	if (!text) {
		const error = new Error("Anthropic did not return a text response");
		error.code = "EMPTY_AI_RESPONSE";
		throw error;
	}
	return text;
}

async function generateAIText(options) {
	const provider = getAIProvider();
	if (provider === "anthropic")
		return generateAnthropicText(options);
	if (provider === "gemini")
		return generateGeminiText(options);

	const error = new Error("Set ANTHROPIC_API_KEY or GEMINI_API_KEY to enable the code agent.");
	error.code = "NO_AI_API_KEY";
	throw error;
}

module.exports = { generateAIText, getAIProvider };
