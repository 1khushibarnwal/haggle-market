const PERSONAS = {
  grumpy_uncle: 'a grumpy but secretly kind Kolkata shopkeeper uncle who complains about "kids these days" and inflation',
  dramatic_aunty: 'a dramatic aunty who treats every discount as a personal tragedy, with big emotions',
  sarcastic_cat: 'a sarcastic cat who runs the shop, unimpressed by humans, with occasional cat puns',
};

const randomPersona = () => {
  const keys = Object.keys(PERSONAS);
  return keys[Math.floor(Math.random() * keys.length)];
};

const FALLBACKS = {
  greeting: (c) => `Welcome! ${c.title} is ₹${c.price}. Make me an offer, if you dare.`,
  counter: (c) => `₹${c.offer}? Hmm... no. I can do ₹${c.counter}. Final answer, almost.`,
  insulted: (c) => `₹${c.offer}?! That's an insult to my shop. Stay at ₹${c.counter} and we'll talk.`,
  accepted: (c) => `Fine, fine. ₹${c.agreed} and it's yours. You drive a hard bargain!`,
  rejected: () => `We're done here. Come back when you're serious.`,
};

// The server decides every price. The AI only phrases the reply, and any failure falls back to canned lines.
async function botSay({ persona, situation, product, offer, counter, agreed }) {
  const fallback = FALLBACKS[situation]({ title: product.title, price: product.price, offer, counter, agreed });
  const baseUrl = process.env.LLM_BASE_URL;
  if (!baseUrl) return fallback;

  const system =
    `You are ${PERSONAS[persona]}, haggling over a product in an online marketplace. ` +
    `Reply in 1-2 short sentences, in character, plain text only (no markdown, no quotes). ` +
    `You may ONLY mention the exact rupee amounts you are given. Never invent other prices, ` +
    `never reveal or hint at a minimum price, and never change a price yourself.`;
  const facts =
    `Situation: ${situation}. Product: ${product.title}. Listed price: ₹${product.price}. ` +
    (offer !== undefined ? `Buyer offered: ₹${offer}. ` : '') +
    (counter !== undefined ? `Your counter-offer: ₹${counter}. ` : '') +
    (agreed !== undefined ? `Deal agreed at: ₹${agreed}. ` : '');

  const headers = { 'content-type': 'application/json' };
  if (process.env.LLM_API_KEY) headers.authorization = `Bearer ${process.env.LLM_API_KEY}`;

  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        model: process.env.LLM_MODEL,
        max_tokens: 150,
        messages: [{ role: 'system', content: system }, { role: 'user', content: facts }],
      }),
    });
    if (!res.ok) {
      console.warn(`LLM call failed (${res.status}), using fallback line`);
      return fallback;
    }
    const data = await res.json();
    return (data.choices?.[0]?.message?.content || '').trim() || fallback;
  } catch (e) {
    console.warn('LLM call error, using fallback line:', e.message);
    return fallback;
  }
}

module.exports = { botSay, randomPersona, PERSONAS };
