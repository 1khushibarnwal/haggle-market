# Pactus

An online marketplace where **buyers haggle with an AI shopkeeper**. Sellers set a secret minimum price for every product, and the **server** decides every price. The AI only does the talking.

> The code repository is still named `haggle-market`.

## How haggling works

1. A buyer opens a product and starts a haggle. One of three shopkeeper personas (a grumpy uncle, a dramatic aunty or a sarcastic cat) greets them.
2. The buyer makes offers. There are at most **5 rounds**.
3. An offer at or above the seller's hidden minimum is accepted at the offered price (never above the listed price).
4. Otherwise the server counters, moving toward the minimum. An offer below **50%** of the listed price is treated as an insult and the counter does not move.
5. An accepted deal can be used **once**, within **24 hours**. If the seller raises the price after the deal, it is no longer valid.

The minimum price is never sent to the browser. If an AI key is configured, the model only rephrases numbers the server already chose; if it fails, built-in lines are used.

## Features

- **Buyers:** browse, search and filter, haggle, cart, coupons, checkout, order history, confirm delivery, cancel and refund before shipping, reviews, wishlist, chat with sellers, notifications.
- **Sellers:** listings with photo upload, order fulfilment, CSV export, analytics, plans (Free: 5 listings at 10% commission; Pro: unlimited at 5%).
- **Admins:** approve sellers, remove listings, platform stats, all orders, coupon manager, email log.
- **Payments:** Razorpay checkout with server-side signature verification; a demo mode when no keys are set.
- **Quality:** automated API tests, rate-limited login and signup, security headers (helmet).

## Tech stack

Node.js 22, Express 4, SQLite (better-sqlite3), JSON Web Tokens and bcrypt, a vanilla JavaScript single-page frontend, and Razorpay. Optional: any OpenAI-compatible API for shopkeeper lines, and SMTP for email.

## Quick start

You need **Node.js 22** (the tested version) and Git. The app lives in `haggle-market-v3/haggle-market`.

```bash
git clone https://github.com/1khushibarnwal/haggle-market.git
cd haggle-market/haggle-market-v3/haggle-market
npm ci
cp .env.example .env        # Windows: copy .env.example .env
```

Open `.env` and set `JWT_SECRET` to a long random string. You can generate one with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Then load the demo data and start the server:

```bash
npm run seed     # fills the database with demo users and products (erases existing data)
npm run dev      # http://localhost:4000
```

Keep the project outside OneDrive or iCloud folders so syncing cannot lock the database file.

## Demo accounts

All use the password `password123`. For local development only.

| Role | Email |
| --- | --- |
| Buyer | buyer@demo.com, ananya@demo.com |
| Seller | riya@demo.com, books@demo.com, tapan@demo.com |
| Seller awaiting approval | newseller@demo.com (approve it from the admin account) |
| Admin | admin@demo.com |

Coupons: `WELCOME10` (10% off) and `HAGGLE20` (20% off).

## Configuration

Settings live in `.env` (see `.env.example`). Restart the server after changing it.

| Variable | Required | Purpose |
| --- | --- | --- |
| `JWT_SECRET` | Yes | Signs login tokens. The server will not start without it. |
| `PORT` | No | Port to listen on (default 4000). |
| `DB_FILE` | No | SQLite file path (default `marketplace.db`). |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | For real payments | Both set = Razorpay checkout. Use `rzp_test_` keys until launch. |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | No | AI-written shopkeeper lines. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | No | Real emails (otherwise they are only logged). |

### Real payments (Razorpay test mode)

1. Create a free Razorpay account and switch the dashboard to **Test Mode**.
2. Generate API keys (Settings, API Keys).
3. Put both keys in `.env` and restart. The start-up message should say `Payments: Razorpay`.
4. Check out as a buyer. Razorpay's documentation lists test card and UPI details. No real money moves with test keys.

Without keys the server prints a **DEMO mode** warning and marks orders paid instantly. Never deploy that way.

### AI shopkeeper lines (optional)

Get a free key at [console.groq.com/keys](https://console.groq.com/keys), then set `LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_API_KEY` and a `LLM_MODEL` from Groq's model list.

### Email (optional)

Set the `SMTP_` variables. For Gmail, create an App Password (it needs 2-step verification) and use it as `SMTP_PASS`.

## Tests

```bash
npm test
```

The suite starts the real app on a random port with a temporary database, so it never touches your development data and can run while `npm run dev` is running.

## Project structure

```
haggle-market-v3/haggle-market/
├── public/            index.html (the single-page app) and styles.css
├── src/
│   ├── server.js      app setup, middleware, rate limits
│   ├── db.js          tables and upgrades
│   ├── config.js      seller plans and commission
│   ├── seed.js        demo data
│   ├── middleware/    authentication and roles
│   ├── routes/        one router per feature
│   └── services/      orders, haggle bot, payments, email, notifications
├── test/              automated API tests
└── .env.example       every setting, documented
```

## Orders and payments in brief

An order is created as **pending** and its stock is reserved. It becomes **paid** only after the payment signature is verified. Unpaid orders are released after 15 minutes. Buyers can cancel and get a refund until an item ships; stock returns to the shop.

## Known limitations

- No Razorpay webhook yet, so a payment made after its order expired is not reconciled automatically.
- The seller Pro-plan upgrade does not charge (test-mode behaviour).
- Making an offer on a product deleted mid-haggle returns a server error, and a buyer can restart haggles without a limit.
- The cart can show an older price than the one charged at checkout.
- SQLite and local uploads suit a demo or small shop, not a large deployment.

## Troubleshooting

- **`Could not locate the bindings file` (better-sqlite3):** you are on a Node version without a matching prebuilt binary, or your npm blocked install scripts. Switch to Node 22 (`nvm install 22 && nvm use 22`), delete `node_modules` and run `npm ci` again.
- **`JWT_SECRET is missing`:** create `.env` from `.env.example` and set the secret.
- **Page looks unstyled:** hard-refresh the browser (`Cmd+Shift+R` or `Ctrl+Shift+R`).
- **Changed `.env` but nothing happened:** restart the server; `.env` is read only at start-up.

## Contributing

1. Create a branch, for example `git switch -c fix/my-change`.
2. Keep each commit small and focused, with a conventional message such as `fix(orders): ...` or `feat(ui): ...`.
3. Run `npm test` before you push.
4. Open a pull request.

## License

No license file has been added yet.
