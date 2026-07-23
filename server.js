const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { Paddle, Environment } = require('@paddle/paddle-node-sdk');

const app = express();
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:8888';

const paddle = new Paddle(process.env.PADDLE_API_KEY, {
  environment: process.env.PADDLE_ENV === 'production' ? Environment.production : Environment.sandbox,
});

app.use(cors({ origin: FRONTEND_URL }));
app.use(express.json());

// Load link catalog (edit links.json to change titles/prices/destinations)
const linksPath = path.join(__dirname, 'links.json');
function loadLinks() {
  return JSON.parse(fs.readFileSync(linksPath, 'utf8'));
}

// Public list — includes the Paddle price ID (not secret) but never the destination URL
app.get('/api/links', (req, res) => {
  const links = loadLinks();
  const publicLinks = links.map(({ id, title, description, displayPrice, paddlePriceId }) => ({
    id,
    title,
    description,
    displayPrice,
    paddlePriceId,
  }));
  res.json(publicLinks);
});

// Verify a completed Paddle transaction and return the real destination URL if paid
app.get('/api/verify-transaction', async (req, res) => {
  const { transaction_id } = req.query;

  if (!transaction_id) {
    return res.status(400).json({ error: 'Missing transaction_id' });
  }

  try {
    const transaction = await paddle.transactions.get(transaction_id);

    const paidStatuses = ['completed', 'paid'];
    if (!paidStatuses.includes(transaction.status)) {
      return res.status(402).json({ error: 'Payment not completed' });
    }

    const linkId = transaction.customData && transaction.customData.linkId;
    const links = loadLinks();
    const link = links.find((l) => l.id === linkId);

    if (!link) {
      return res.status(404).json({ error: 'Link not found' });
    }

    res.json({ title: link.title, destinationUrl: link.destinationUrl });
  } catch (err) {
    console.error('Paddle verification failed:', err.message);
    res.status(500).json({ error: 'Could not verify transaction' });
  }
});

app.get('/', (req, res) => res.send('Link-unlock backend (Paddle) is running.'));

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
