import axios from "axios";
import { stripBlocks } from "./blocks";

const CHAT_API_URL =
  process.env.REACT_APP_CHAT_API_URL ||
  "https://o4o85dyht7.execute-api.ap-south-1.amazonaws.com/default/vjsdev-chat";

// Converts the UI message list into the Gemini-style history the backend
// expects. Rich blocks are stripped to keep the history small; the welcome
// message and failed replies are skipped.
function toHistory(messages) {
  return messages
    .filter((m) => !m.welcome && !m.error && m.text)
    .map((m) => ({
      role: m.from === "bot" ? "model" : "user",
      parts: [{ text: m.from === "bot" ? stripBlocks(m.text) : m.text }],
    }));
}

async function post(history) {
  const { data } = await axios.post(
    CHAT_API_URL,
    { conversationContext: history },
    { timeout: 35000 }
  );
  if (data.statusCode !== 200) throw new Error("Bad status " + data.statusCode);
  const body = JSON.parse(data.body);
  return body.candidates[0].content.parts[0].text;
}

// One retry: the backend already falls back across several models.
export async function askBot(messages) {
  const history = toHistory(messages);
  try {
    return await post(history);
  } catch (e) {
    return post(history);
  }
}
