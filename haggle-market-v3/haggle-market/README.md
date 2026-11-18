# Haggle Market

A marketplace where buyers haggle with an AI shopkeeper. Sellers set a secret minimum price, and the **server** decides every price. The AI only speaks.

## Run it (Windows, Mac or Linux; needs Node.js 18+)

    npm install
    npm run seed
    npm run dev

Open http://localhost:4000

Tip: keep this folder outside OneDrive (for example C:\dev\haggle-market) so syncing doesn't lock the database.

## Demo logins (password: password123)

- Buyer: buyer@demo.com
- Seller: riya@demo.com, books@demo.com, tapan@demo.com
- Seller awaiting approval: newseller@demo.com (approve it from the admin account)
- Admin: admin@demo.com

## Features

- Sign up and log in as buyer or seller (admin is seeded)
- Browse, search, filter by category, product pages
- Haggle chat with 3 shopkeeper personas, 5 rounds, secret minimum price
- Cart, checkout (test-mode payment), order history, "mark as received"
- Seller dashboard: add, edit, delete listings, photo upload, fulfil orders, earnings
- Admin: approve sellers, remove listings, stats, all orders, 10% commission tracking
- Reviews (only after delivery, one per product)
- Seller plans: Free (5 listings, 10% commission) and Pro (unlimited, 5% commission), test-mode upgrade
- Seller analytics: 14-day earnings chart, top products, CSV export of orders
- Coupons: admin creates codes (try WELCOME10), buyers apply them in the cart
- In-app notifications (new orders, shipping, approvals), wishlist, account page with password change
- Payments: Razorpay checkout with server-side signature verification. Without keys it runs in demo mode
- Cancel and refund: cancel any order before it ships (stock returns, refund via Razorpay), unpaid orders expire after 15 minutes
- Email notifications via SMTP (opt-out on the Account page), with an email log on the Admin page when SMTP is off
- Seller-buyer chat on every product, with unread alerts
- Security: rate-limited login and signup, security headers (helmet)

## Optional: AI-written shopkeeper lines (free with Groq)

Without a key the shopkeeper uses built-in lines. For AI lines, get a free key at console.groq.com/keys and uncomment the 3 `LLM_` lines in `.env`, then restart.

## Reset the demo data

    npm run seed

## Where things are

- `src/server.js` starts the app, `src/db.js` defines the tables
- `src/routes/` has one file per feature, `src/services/haggleBot.js` is the shopkeeper
- `public/index.html` is the whole frontend

## Turn on real payments (Razorpay test mode)

1. Create a free account at razorpay.com and switch the dashboard to Test Mode.
2. Copy the Key Id and Key Secret from Settings, API Keys.
3. In `.env`, uncomment `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` and paste them in. Restart the server.
4. Check out as a buyer. Razorpay's own documentation lists the test card and UPI details to use. No real money moves with test keys.

## Turn on real emails

In `.env`, uncomment the `SMTP_` lines. For Gmail, create an App Password (needs 2-step verification) and use it as `SMTP_PASS`. Restart the server.
