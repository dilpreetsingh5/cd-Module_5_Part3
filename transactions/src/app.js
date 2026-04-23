const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const app = express();
const port = process.env.PORT || 3000;

// Enhanced logging
console.log('Starting transactions service...');
console.log('MongoDB URI:', process.env.MONGO_URI || 'mongodb://mongo:27017');

app.use(express.json());
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.url}`);
  next();
});

const mongoUri = process.env.MONGO_URI || 'mongodb://mongo:27017';
const client = new MongoClient(mongoUri);

// Connection with retry logic
async function connectToMongo() {
  try {
    console.log('Attempting MongoDB connection...');
    await client.connect();
    await client.db().command({ ping: 1 });
    console.log('Successfully connected to MongoDB!');
  } catch (err) {
    console.error('MongoDB connection failed:', err);
    process.exit(1);
  }
}

connectToMongo();

function groupTransactionsByMonth(transactions = []) {
  const buckets = new Map();
  for (const txn of transactions) {
    if (!txn || !txn.date) {
      continue;
    }
    const date = typeof txn.date === 'string' ? new Date(txn.date) : new Date(txn.date);
    if (Number.isNaN(date.getTime())) {
      continue;
    }
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const key = `${year}-${month}`;
    if (!buckets.has(key)) {
      buckets.set(key, { year, month, transactions: [] });
    }
    buckets.get(key).transactions.push({
      type: txn.type,
      amount: txn.amount,
      date: date.toISOString(),
    });
  }
  return Array.from(buckets.values()).sort((a, b) => (b.year - a.year) || (b.month - a.month));
}

app.get('/api/transactions', async (req, res) => {
  try {
    const db = client.db('bank_app');
    const users = await db.collection('users').find().toArray();
    const response = users.map((user) => ({
      userId: user._id,
      first_name: user.first_name,
      last_name: user.last_name,
      monthly: groupTransactionsByMonth(user.transactions || []),
    }));
    res.json(response);
  } catch (err) {
    console.error('Error processing request:', err);
    res.status(500).json({ error: 'Server Error', details: err.message });
  }
});

app.get('/api/transactions/:userId', async (req, res) => {
  console.log(`Handling request for user: ${req.params.userId}`);
  
  try {
    const db = client.db('bank_app');
    
    // Validate user ID
    let userId;
    try {
      userId = new ObjectId(req.params.userId);
    } catch (err) {
      console.error('Invalid user ID format:', err);
      return res.status(400).json({ error: 'Invalid user ID format' });
    }

    // Check user exists
    const user = await db.collection('users').findOne({ _id: userId });
    if (!user) {
      console.log('User not found in database');
      return res.status(404).json({ error: 'User not found' });
    }

    console.log(`Found user with ${user.transactions?.length || 0} transactions`);
    const monthly = groupTransactionsByMonth(user.transactions || []);
    console.log(`Returning ${monthly.length} transaction groups`);
    res.json({
      userId: user._id,
      first_name: user.first_name,
      last_name: user.last_name,
      monthly,
    });
    
  } catch (err) {
    console.error('Error processing request:', err);
    res.status(500).json({ error: 'Server Error', details: err.message });
  }
});

app.listen(port, () => {
  console.log(`Transactions service running on http://localhost:${port}`);
});
