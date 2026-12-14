# Ask 25 coach: one-off setup (about 20 minutes)

You need two accounts: a **Claude Console** account (pay-as-you-go API, separate from a Claude.ai subscription) and a free **Cloudflare** account. The API key goes straight from the Claude Console into Cloudflare. It never goes in the app, on your phone, in GitHub or in a chat.

Easiest on a laptop. It works on an iPhone too, but the Cloudflare code editor is fiddly on a small screen.

## 1. Claude Console: credit, spend limit and key

1. Sign up at [platform.claude.com](https://platform.claude.com).
2. **Billing:** buy a small amount of prepaid credit (for example $10). Leave **auto-reload off**, so the most you can ever spend is what you put in.
3. **Settings > Limits / Spend limits** ([link](https://platform.claude.com/settings/spend-limits)): set a monthly limit, for example $20.
4. **API keys > Create key**, name it `project25`. Copy it once, for step 2.6. Don't paste it anywhere else.

## 2. Cloudflare: the relay

1. Sign up at [dash.cloudflare.com](https://dash.cloudflare.com) (Free plan).
2. **Storage & databases > KV > Create**: name it `project25-spend`. This only stores a running spend total per day, never your messages.
3. **Workers & Pages > Create > Create Worker** (Hello World template), name it `project25-coach`, **Deploy**.
4. **Edit code**: delete everything, paste the whole of [`worker/index.js`](worker/index.js) from this repo, **Deploy**.
5. Worker **Settings > Bindings > Add > KV namespace**: variable name `SPEND`, namespace `project25-spend`.
6. Worker **Settings > Variables and secrets > Add**:

   | Name | Type | Value |
   |---|---|---|
   | `ANTHROPIC_API_KEY` | Secret | the key from step 1.4 |
   | `DEVICE_TOKEN` | Secret | from the app (step 3.2) |
   | `ALLOWED_ORIGIN` | Text | `https://louislid.github.io` |
   | `DAILY_CAP_USD` | Text | `1.25` (about £1 a day) |
   | `MONTHLY_CAP_USD` | Text | `19` (about £15 a month) |

7. Copy the Worker's address, like `https://project25-coach.<your-subdomain>.workers.dev`.

## 3. In the app

1. Open **Project 25 > Ask 25 (Today card) > settings cog**.
2. **Create device token**, **Copy**, and paste it into Cloudflare as `DEVICE_TOKEN` (step 2.6). Save in Cloudflare.
3. Paste the Worker address into **Relay address**, **Save**, then **Test connection**. You should see "Connected" with the model and your caps.
4. Read what gets sent, tick the box and **Switch on**.
5. Check **What the coach can see**. Mood, journal, sobriety and finance are off until you switch them on.

## If something goes wrong

| Message | Fix |
|---|---|
| "rejected this phone" | The device token in the app and in Cloudflare don't match. Copy it again. |
| "does not accept requests from this address" | `ALLOWED_ORIGIN` must be exactly `https://louislid.github.io` (no slash at the end). |
| "missing its API key" | Add the `ANTHROPIC_API_KEY` secret. |
| "rejected the API key" | Create a new key in the Claude Console and replace the secret. |
| "out of credit" | Top up in the Claude Console. |
| "SPEND store is missing" | Add the KV binding (step 2.5). Without it the caps can't be enforced. |
| Spend cap reached | Wait for tomorrow or next month, or raise the cap in Cloudflare. |

To revoke a lost phone: **Replace token** in the app (or change `DEVICE_TOKEN` in Cloudflare). To stop everything: delete the key in the Claude Console.
