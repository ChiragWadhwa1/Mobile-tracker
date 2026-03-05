# 📦 Stock Tracker Bot

A Telegram bot that tracks product availability on Flipkart, Amazon.in, Zepto, BigBasket, and Swiggy Instamart. Get notified the instant a product comes back in stock.

## ✨ Features

- 🔔 **IN STOCK only alerts** — zero spam
- 💰 **Price shown** on every notification
- ♾️ **Tracks forever** — until you manually stop it
- 🔄 Checks every 5 minutes
- 📦 Supports **Flipkart, Amazon.in, Zepto, BigBasket, Instamart**

## 🏗️ Tech Stack

| Layer        | Technology                     |
|--------------|--------------------------------|
| Runtime      | Node.js 20 + TypeScript        |
| Bot          | Telegraf.js                    |
| Database     | MongoDB + Mongoose             |
| Job Queue    | Bull (Redis) or node-cron      |
| HTTP Scraper | Axios + axios-cookiejar-support|
| Validation   | Zod                            |
| Deploy       | Docker / Railway               |

## 🚀 Setup

### 1. Clone & Install
```bash
git clone https://github.com/yourname/stock-tracker-bot
cd stock-tracker-bot
npm install
```

### 2. Environment Variables
```bash
cp .env.example .env
```
Edit `.env`:
```env
BOT_TOKEN=your_telegram_bot_token
MONGO_URI=mongodb+srv://...
REDIS_HOST=localhost     # optional
REDIS_PORT=6379          # optional
TRACKER_ENABLED=true
CHECK_INTERVAL_MINUTES=5
NODE_ENV=production
PORT=3000
```

### 3. Run
```bash
# Development
npm run dev

# Production
npm run build
npm start
```

### 4. Deploy to Railway
1. Push to GitHub
2. Connect repo in Railway
3. Add environment variables in Railway dashboard
4. Railway auto-builds via Dockerfile

## 📋 Bot Commands

| Command       | Description                     |
|---------------|---------------------------------|
| `/start`      | Welcome message                 |
| `/list`       | All tracked products + prices   |
| `/stop`       | Stop tracking a product         |
| `/checkNow`   | Immediate check of all products |
| `/status`     | Your tracking summary           |
| `/pause`      | Pause notifications             |
| `/resume`     | Resume notifications            |

Send any product URL to start tracking it.

## 📁 Project Structure

```
src/
├── config/
│   ├── env.ts          # Zod-validated environment
│   ├── db.ts           # MongoDB connection
│   └── redis.ts        # Redis client (optional)
├── models/
│   └── user.model.ts   # Mongoose User + TrackedProduct schema
├── scrapers/
│   ├── base.scraper.ts # Shared axios, UA rotation, price parsing
│   ├── flipkart.scraper.ts
│   ├── amazon.scraper.ts
│   ├── zepto.scraper.ts
│   ├── bigbasket.scraper.ts
│   ├── instamart.scraper.ts
│   └── index.ts        # Central router
├── jobs/
│   └── tracker.job.ts  # Bull queue + cron fallback
├── bot/
│   └── commands.ts     # All Telegram handlers
└── server.ts           # Entry point
```
