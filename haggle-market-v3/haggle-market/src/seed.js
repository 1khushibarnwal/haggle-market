require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./db');

db.exec(`
  DELETE FROM messages; DELETE FROM conversations; DELETE FROM emails; DELETE FROM notifications; DELETE FROM wishlist; DELETE FROM coupons; DELETE FROM reviews; DELETE FROM order_items; DELETE FROM orders; DELETE FROM haggles;
  DELETE FROM products; DELETE FROM users; DELETE FROM sqlite_sequence;
`);

const hash = bcrypt.hashSync('password123', 10);
const addUser = db.prepare('INSERT INTO users (name, email, password_hash, role, approved) VALUES (?, ?, ?, ?, ?)');
const id = (r) => Number(r.lastInsertRowid);

const sellers = [
  id(addUser.run('Riya Handmade', 'riya@demo.com', hash, 'seller', 1)),
  id(addUser.run('Old Book Adda', 'books@demo.com', hash, 'seller', 1)),
  id(addUser.run('Tinkerer Tapan', 'tapan@demo.com', hash, 'seller', 1)),
];
addUser.run('New Seller (pending approval)', 'newseller@demo.com', hash, 'seller', 0);
const buyer = id(addUser.run('Demo Buyer', 'buyer@demo.com', hash, 'buyer', 1));
const buyer2 = id(addUser.run('Ananya', 'ananya@demo.com', hash, 'buyer', 1));
addUser.run('Admin', 'admin@demo.com', hash, 'admin', 1);

// [seller index, title, description, category, price, min_price, stock]
const products = [
  [0, 'Hand-painted Terracotta Diya Set', 'Set of 6 diyas, painted by hand.', 'decor', 450, 300, 10],
  [0, 'Macrame Wall Hanging', 'Boho cotton rope wall art, 60cm.', 'decor', 1200, 800, 4],
  [0, 'Mini Succulent Terrarium', 'Glass jar with 3 live succulents.', 'plants', 700, 500, 6],
  [0, 'Embroidered Tote Bag', 'Canvas tote with floral embroidery.', 'fashion', 550, 380, 8],
  [1, 'Feluda Complete Collection (Used)', 'Good condition, Bengali edition.', 'books', 900, 600, 2],
  [1, 'Vintage Postcard Bundle', '25 postcards from the 1960s-80s.', 'collectibles', 650, 400, 3],
  [1, 'Engineering Maths Notes + Textbook', 'Neatly highlighted, semester 1-2.', 'books', 400, 250, 5],
  [1, 'Second-hand Sketchbook Set', 'A4 sketchbooks, barely used.', 'stationery', 300, 180, 7],
  [2, 'Refurbished Pocket Radio', 'Works on FM, new battery cover.', 'electronics', 1500, 1000, 2],
  [2, 'DIY Arduino Starter Kit', 'Includes board, LEDs, sensors, guide.', 'electronics', 2200, 1600, 5],
  [2, 'Restored Analog Wristwatch', 'Cleaned, oiled, new strap.', 'collectibles', 2800, 2000, 1],
  [2, 'Retro Desk Lamp', 'Brass finish, warm bulb included.', 'decor', 1800, 1250, 3],
];
const addProduct = db.prepare(`INSERT INTO products (seller_id, title, description, category, price, min_price, stock, image_url)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
products.forEach(([s, t, d, c, p, m, st], i) =>
  addProduct.run(sellers[s], t, d, c, p, m, st, `https://picsum.photos/seed/haggle${i + 1}/600/400`));

const addReview = db.prepare('INSERT INTO reviews (product_id, buyer_id, rating, comment) VALUES (?, ?, ?, ?)');
addReview.run(1, buyer, 5, 'Beautiful colours, arrived well packed.');
addReview.run(1, buyer2, 4, 'Lovely diyas, slightly smaller than expected.');
addReview.run(5, buyer2, 5, 'All the books were in great shape.');
addReview.run(10, buyer, 4, 'Great kit for beginners.');

db.prepare("UPDATE users SET plan = 'pro' WHERE id = ?").run(sellers[2]); // Tapan is on the Pro plan

// Two weeks of past orders so the seller analytics charts look alive
const prodRows = db.prepare('SELECT id, seller_id, price FROM products').all();
const addOrder = db.prepare("INSERT INTO orders (buyer_id, total, address, created_at) VALUES (?, ?, ?, datetime('now', ?))");
const addItem = db.prepare("INSERT INTO order_items (order_id, product_id, seller_id, quantity, unit_price, commission, status) VALUES (?, ?, ?, ?, ?, ?, 'delivered')");
for (let d = 0; d < 13; d++) {
  for (let k = 0; k < (d % 3) + 1; k++) {
    const p = prodRows[(d * 3 + k * 5) % prodRows.length];
    const qty = 1 + ((d + k) % 2), unit = Math.round(p.price * 0.9);
    const o = addOrder.run(d % 2 ? buyer : buyer2, unit * qty, 'Demo address, Kolkata', `-${d} days`);
    addItem.run(o.lastInsertRowid, p.id, p.seller_id, qty, unit, Math.round(unit * qty * (p.seller_id === sellers[2] ? 0.05 : 0.1)));
  }
}
const addCoupon = db.prepare('INSERT INTO coupons (code, percent, max_uses) VALUES (?, ?, ?)');
addCoupon.run('WELCOME10', 10, 0);
addCoupon.run('HAGGLE20', 20, 50);
db.prepare('INSERT INTO notifications (user_id, message) VALUES (?, ?)').run(sellers[0], 'Welcome to Haggle Market! List your first product.');

const conv = db.prepare('INSERT INTO conversations (product_id, buyer_id, seller_id) VALUES (?, ?, ?)').run(1, buyer, sellers[0]);
const addMsg = db.prepare('INSERT INTO messages (conversation_id, sender_id, body, is_read) VALUES (?, ?, ?, ?)');
addMsg.run(conv.lastInsertRowid, buyer, 'Hi! Can you paint the diyas in blue and gold?', 1);
addMsg.run(conv.lastInsertRowid, sellers[0], 'Of course! A custom set takes about 3 days.', 0);

console.log('Seeded! All demo accounts use the password: password123');
console.log('  admin:  admin@demo.com');
console.log('  seller: riya@demo.com | books@demo.com | tapan@demo.com | newseller@demo.com (pending)');
console.log('  coupons: WELCOME10 (10% off), HAGGLE20 (20% off)');
console.log('  buyer:  buyer@demo.com | ananya@demo.com');
