const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const username = process.env.TELEGRAM_BOT_USERNAME?.trim();
const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
const origin = process.env.NEXT_PUBLIC_APP_URL;

async function telegram(method, body = {}) {
  const response = await fetch(
    "https://api.telegram.org/bot" + token + "/" + method,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    },
  );
  const json = await response.json();
  if (!response.ok || json.ok !== true)
    throw new Error(method + " failed (HTTP " + response.status + ").");
  return json.result;
}

async function setup() {
  if (
    !token ||
    !/^\d+:[\w-]+$/.test(token) ||
    !username ||
    !/^[a-z0-9_]{2,29}bot$/i.test(username) ||
    !secret ||
    !/^[\w-]{32,256}$/.test(secret)
  )
    throw new Error(
      "Set TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME and TELEGRAM_WEBHOOK_SECRET in the operator environment.",
    );
  if (!origin || !URL.canParse(origin) || new URL(origin).protocol !== "https:")
    throw new Error("Set NEXT_PUBLIC_APP_URL to the deployed HTTPS origin.");
  const target = new URL("/api/telegram/webhook", new URL(origin).origin).href;
  const bot = await telegram("getMe");
  if (!bot.is_bot || bot.username?.toLowerCase() !== username.toLowerCase())
    throw new Error("The bot token and username belong to different bots.");
  const before = await telegram("getWebhookInfo");
  if (
    before.url &&
    before.url !== target &&
    !process.argv.includes("--replace")
  )
    throw new Error(
      "This bot already serves a different webhook. Use a dedicated bot, or pass --replace to move it.",
    );
  await telegram("setWebhook", {
    url: target,
    secret_token: secret,
    max_connections: 1,
    allowed_updates: ["message", "my_chat_member"],
  });
  const after = await telegram("getWebhookInfo");
  if (after.url !== target)
    throw new Error("Telegram has not confirmed the new webhook URL.");
  console.log("Registered @" + bot.username + " with " + target + ".");
}

setup().catch((error) => {
  console.error(
    error instanceof TypeError ? "Could not reach Telegram." : error.message,
  );
  process.exitCode = 1;
});
