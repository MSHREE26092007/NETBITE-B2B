/**
 * Registers NetBite -> Zoho CRM outbound Workflow Webhooks (reverse sync: Zoho -> NetBite)
 * once you have a public HTTPS URL (e.g., production domain or ngrok/Cloudflare tunnel).
 *
 * Usage:
 *   node --use-system-ca scripts/setup-zoho-webhooks.mjs https://your-domain.com
 */
import fs from "node:fs";
import path from "node:path";

const baseUrl = process.argv[2]?.replace(/\/+$/, "");
if (!baseUrl || !baseUrl.startsWith("https://")) {
  console.error(
    "Usage: node --use-system-ca scripts/setup-zoho-webhooks.mjs https://your-public-domain.com"
  );
  process.exit(1);
}

const envPath = path.resolve("customer", ".env.local");
const envContent = fs.readFileSync(envPath, "utf8");
const getEnv = (k) => {
  const m = envContent.match(new RegExp(`^${k}=(.*)$`, "m"));
  return m ? m[1].trim() : "";
};

const clientId = getEnv("ZOHO_CLIENT_ID");
const clientSecret = getEnv("ZOHO_CLIENT_SECRET");
const refreshToken = getEnv("ZOHO_REFRESH_TOKEN");
const webhookSecret = getEnv("ZOHO_WEBHOOK_SECRET");
const accountsUrl = getEnv("ZOHO_ACCOUNTS_URL") || "https://accounts.zoho.in";
const apiBase = getEnv("ZOHO_API_BASE") || "https://www.zohoapis.in/crm/v8";

const tokenRes = await fetch(`${accountsUrl}/oauth/v2/token`, {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "refresh_token",
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
  }).toString(),
});
const { access_token: token } = await tokenRes.json();
if (!token) throw new Error("Failed to obtain Zoho access token");

async function api(method, endpoint, body) {
  const res = await fetch(`${apiBase}${endpoint}`, {
    method,
    headers: {
      Authorization: `Zoho-oauthtoken ${token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  try { return { status: res.status, data: JSON.parse(text) }; }
  catch { return { status: res.status, text }; }
}

const webhookUrl = `${baseUrl}/api/webhooks/zoho`;

const dealsWebhook = await api("POST", "/settings/automation/webhooks", {
  webhooks: [
    {
      module: { api_name: "Deals" },
      name: "NetBite Deals Reverse Sync",
      description: "Pushes Zoho Deal stage changes back into NetBite orders/restaurants.",
      url: webhookUrl,
      http_method: "POST",
      authentication: { type: "general" },
      headers: webhookSecret
        ? [{ name: "x-zoho-webhook-secret", value: webhookSecret }]
        : [],
      body: {
        type: "raw",
        format: "JSON",
        raw_data_content: JSON.stringify({
          module: "Deals",
          Pipeline: "${!Deals.Pipeline}",
          Stage: "${!Deals.Stage}",
          NetBite_Order_ID: "${!Deals.NetBite_Order_ID}",
          NetBite_Restaurant_ID: "${!Deals.NetBite_Restaurant_ID}",
        }),
      },
    },
  ],
});
console.log("Deals webhook:", dealsWebhook.status, JSON.stringify(dealsWebhook.data));

const casesWebhook = await api("POST", "/settings/automation/webhooks", {
  webhooks: [
    {
      module: { api_name: "Cases" },
      name: "NetBite Cases Reverse Sync",
      description: "Pushes Zoho Case status updates back into NetBite support_tickets.",
      url: webhookUrl,
      http_method: "POST",
      authentication: { type: "general" },
      headers: webhookSecret
        ? [{ name: "x-zoho-webhook-secret", value: webhookSecret }]
        : [],
      body: {
        type: "raw",
        format: "JSON",
        raw_data_content: JSON.stringify({
          module: "Cases",
          Status: "${!Cases.Status}",
          NetBite_Ticket_ID: "${!Cases.NetBite_Ticket_ID}",
        }),
      },
    },
  ],
});
console.log("Cases webhook:", casesWebhook.status, JSON.stringify(casesWebhook.data));
