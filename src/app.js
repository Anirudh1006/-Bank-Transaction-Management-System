const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const crypto = require('crypto');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-change-me';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// ---- money helpers: amounts are stored as integer paise ----
function toMinor(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new HttpError(400, 'Amount must be a positive number');
  const minor = Math.round(n * 100);
  if (Math.abs(minor / 100 - n) > 1e-9) throw new HttpError(400, 'Amount can have at most 2 decimal places');
  if (minor > 100000000 * 100) throw new HttpError(400, 'Amount exceeds the per-transaction limit');
  return minor;
}
const toMajor = (minor) => minor / 100;

function fmtAccount(a) {
  return { ...a, balance: toMajor(a.balance) };
}
function fmtTxn(t) {
  return { ...t, amount: toMajor(t.amount), balance_after: toMajor(t.balance_after) };
}

function createApp(db) {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  const wrap = (fn) => (req, res, next) => {
    try { fn(req, res, next); } catch (e) { next(e); }
  };

  // ---- auth middleware ----
  const auth = (req, res, next) => {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    try {
      req.user = jwt.verify(token, JWT_SECRET);
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
  const adminOnly = (req, res, next) =>
    req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admin access required' });

  // Customers may only touch their own accounts.
  function getAccountFor(user, id) {
    const acc = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
    if (!acc) throw new HttpError(404, 'Account not found');
    if (user.role !== 'admin' && acc.customer_id !== user.customerId) {
      throw new HttpError(403, 'You do not have access to this account');
    }
    return acc;
  }

  const newAccountNumber = () => {
    for (;;) {
      const n = '10' + crypto.randomInt(0, 1e10).toString().padStart(10, '0');
      if (!db.prepare('SELECT 1 FROM accounts WHERE account_number = ?').get(n)) return n;
    }
  };

  // ================= AUTH =================
  app.post('/api/auth/register', wrap((req, res) => {
    const { username, password, name, email, phone } = req.body || {};
    if (!username || !password || !name || !email) throw new HttpError(400, 'username, password, name and email are required');
    if (String(password).length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
    if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) throw new HttpError(409, 'Username already taken');
    if (db.prepare('SELECT 1 FROM customers WHERE email = ?').get(email)) throw new HttpError(409, 'Email already registered');
    const tx = db.transaction(() => {
      const c = db.prepare('INSERT INTO customers (name, email, phone) VALUES (?,?,?)').run(name, email, phone || null);
      db.prepare('INSERT INTO users (username, password_hash, role, customer_id) VALUES (?,?,?,?)')
        .run(username, bcrypt.hashSync(password, 10), 'customer', c.lastInsertRowid);
      return c.lastInsertRowid;
    });
    res.status(201).json({ customerId: tx() });
  }));

  app.post('/api/auth/login', wrap((req, res) => {
    const { username, password } = req.body || {};
    const u = db.prepare('SELECT * FROM users WHERE username = ?').get(username || '');
    if (!u || !bcrypt.compareSync(password || '', u.password_hash)) throw new HttpError(401, 'Invalid username or password');
    const payload = { userId: u.id, role: u.role, customerId: u.customer_id };
    res.json({
      token: jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' }),
      user: { username: u.username, role: u.role, customerId: u.customer_id },
    });
  }));

  // ================= CUSTOMERS (admin) =================
  app.get('/api/customers', auth, adminOnly, wrap((req, res) => {
    res.json(db.prepare('SELECT * FROM customers ORDER BY id').all());
  }));

  app.post('/api/customers', auth, adminOnly, wrap((req, res) => {
    const { name, email, phone } = req.body || {};
    if (!name || !email) throw new HttpError(400, 'name and email are required');
    if (db.prepare('SELECT 1 FROM customers WHERE email = ?').get(email)) throw new HttpError(409, 'Email already registered');
    const r = db.prepare('INSERT INTO customers (name, email, phone) VALUES (?,?,?)').run(name, email, phone || null);
    res.status(201).json(db.prepare('SELECT * FROM customers WHERE id = ?').get(r.lastInsertRowid));
  }));

  app.put('/api/customers/:id', auth, adminOnly, wrap((req, res) => {
    const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
    if (!c) throw new HttpError(404, 'Customer not found');
    const { name = c.name, email = c.email, phone = c.phone } = req.body || {};
    const dup = db.prepare('SELECT 1 FROM customers WHERE email = ? AND id != ?').get(email, c.id);
    if (dup) throw new HttpError(409, 'Email already registered');
    db.prepare('UPDATE customers SET name=?, email=?, phone=? WHERE id=?').run(name, email, phone, c.id);
    res.json(db.prepare('SELECT * FROM customers WHERE id = ?').get(c.id));
  }));

  // ================= ACCOUNTS =================
  app.get('/api/accounts', auth, wrap((req, res) => {
    const rows = req.user.role === 'admin'
      ? db.prepare('SELECT a.*, c.name AS customer_name FROM accounts a JOIN customers c ON c.id = a.customer_id ORDER BY a.id').all()
      : db.prepare('SELECT a.*, c.name AS customer_name FROM accounts a JOIN customers c ON c.id = a.customer_id WHERE a.customer_id = ? ORDER BY a.id').all(req.user.customerId);
    res.json(rows.map(fmtAccount));
  }));

  app.post('/api/accounts', auth, wrap((req, res) => {
    const { type = 'SAVINGS', initialDeposit = 0 } = req.body || {};
    let customerId = req.user.customerId;
    if (req.user.role === 'admin') customerId = req.body.customerId;
    if (!customerId || !db.prepare('SELECT 1 FROM customers WHERE id = ?').get(customerId)) throw new HttpError(400, 'Valid customerId is required');
    if (!['SAVINGS', 'CURRENT'].includes(type)) throw new HttpError(400, 'type must be SAVINGS or CURRENT');
    const initial = Number(initialDeposit) > 0 ? toMinor(initialDeposit) : 0;
    const tx = db.transaction(() => {
      const r = db.prepare('INSERT INTO accounts (account_number, customer_id, type, balance) VALUES (?,?,?,?)')
        .run(newAccountNumber(), customerId, type, initial);
      if (initial > 0) {
        db.prepare('INSERT INTO transactions (account_id, type, amount, balance_after, description) VALUES (?,?,?,?,?)')
          .run(r.lastInsertRowid, 'DEPOSIT', initial, initial, 'Initial deposit');
      }
      return r.lastInsertRowid;
    });
    res.status(201).json(fmtAccount(db.prepare('SELECT * FROM accounts WHERE id = ?').get(tx())));
  }));

  app.get('/api/accounts/:id', auth, wrap((req, res) => {
    res.json(fmtAccount(getAccountFor(req.user, req.params.id)));
  }));

  app.patch('/api/accounts/:id/status', auth, adminOnly, wrap((req, res) => {
    const acc = getAccountFor(req.user, req.params.id);
    const { status } = req.body || {};
    if (!['ACTIVE', 'FROZEN', 'CLOSED'].includes(status)) throw new HttpError(400, 'status must be ACTIVE, FROZEN or CLOSED');
    if (acc.status === 'CLOSED') throw new HttpError(409, 'Closed accounts cannot be changed');
    if (status === 'CLOSED' && acc.balance !== 0) throw new HttpError(409, 'Account balance must be zero before closing');
    db.prepare('UPDATE accounts SET status = ? WHERE id = ?').run(status, acc.id);
    res.json(fmtAccount(db.prepare('SELECT * FROM accounts WHERE id = ?').get(acc.id)));
  }));

  // ================= TRANSACTIONS =================
  const requireActive = (acc) => {
    if (acc.status !== 'ACTIVE') throw new HttpError(409, `Account ${acc.account_number} is ${acc.status.toLowerCase()}`);
  };

  const record = (accId, type, amount, balanceAfter, relatedId, desc) =>
    db.prepare('INSERT INTO transactions (account_id, type, amount, balance_after, related_account_id, description) VALUES (?,?,?,?,?,?)')
      .run(accId, type, amount, balanceAfter, relatedId, desc || null);

  app.post('/api/transactions/deposit', auth, wrap((req, res) => {
    const { accountId, amount, description } = req.body || {};
    const amt = toMinor(amount);
    const result = db.transaction(() => {
      const acc = getAccountFor(req.user, accountId);
      requireActive(acc);
      const bal = acc.balance + amt;
      db.prepare('UPDATE accounts SET balance = ? WHERE id = ?').run(bal, acc.id);
      record(acc.id, 'DEPOSIT', amt, bal, null, description);
      return bal;
    })();
    res.status(201).json({ balance: toMajor(result) });
  }));

  app.post('/api/transactions/withdraw', auth, wrap((req, res) => {
    const { accountId, amount, description } = req.body || {};
    const amt = toMinor(amount);
    const result = db.transaction(() => {
      const acc = getAccountFor(req.user, accountId);
      requireActive(acc);
      if (acc.balance < amt) throw new HttpError(422, 'Insufficient funds');
      const bal = acc.balance - amt;
      db.prepare('UPDATE accounts SET balance = ? WHERE id = ?').run(bal, acc.id);
      record(acc.id, 'WITHDRAWAL', amt, bal, null, description);
      return bal;
    })();
    res.status(201).json({ balance: toMajor(result) });
  }));

  app.post('/api/transactions/transfer', auth, wrap((req, res) => {
    const { fromAccountId, toAccountNumber, amount, description } = req.body || {};
    const amt = toMinor(amount);
    const result = db.transaction(() => {
      const from = getAccountFor(req.user, fromAccountId);
      const to = db.prepare('SELECT * FROM accounts WHERE account_number = ?').get(String(toAccountNumber || ''));
      if (!to) throw new HttpError(404, 'Destination account not found');
      if (to.id === from.id) throw new HttpError(400, 'Cannot transfer to the same account');
      requireActive(from);
      requireActive(to);
      if (from.balance < amt) throw new HttpError(422, 'Insufficient funds');
      const fromBal = from.balance - amt;
      const toBal = to.balance + amt;
      db.prepare('UPDATE accounts SET balance = ? WHERE id = ?').run(fromBal, from.id);
      db.prepare('UPDATE accounts SET balance = ? WHERE id = ?').run(toBal, to.id);
      record(from.id, 'TRANSFER_OUT', amt, fromBal, to.id, description);
      record(to.id, 'TRANSFER_IN', amt, toBal, from.id, description);
      return fromBal;
    })();
    res.status(201).json({ balance: toMajor(result) });
  }));

  // history with filters
  function queryTxns(accountId, q) {
    const where = ['t.account_id = ?'];
    const params = [accountId];
    if (q.type) {
      if (!['DEPOSIT', 'WITHDRAWAL', 'TRANSFER_OUT', 'TRANSFER_IN'].includes(q.type)) throw new HttpError(400, 'Invalid type filter');
      where.push('t.type = ?'); params.push(q.type);
    }
    if (q.from) { where.push("date(t.created_at) >= date(?)"); params.push(q.from); }
    if (q.to) { where.push("date(t.created_at) <= date(?)"); params.push(q.to); }
    return db.prepare(`
      SELECT t.*, ra.account_number AS related_account_number
      FROM transactions t LEFT JOIN accounts ra ON ra.id = t.related_account_id
      WHERE ${where.join(' AND ')} ORDER BY t.id DESC`).all(...params);
  }

  app.get('/api/accounts/:id/transactions', auth, wrap((req, res) => {
    const acc = getAccountFor(req.user, req.params.id);
    res.json(queryTxns(acc.id, req.query).map(fmtTxn));
  }));

  app.get('/api/accounts/:id/statement.csv', auth, wrap((req, res) => {
    const acc = getAccountFor(req.user, req.params.id);
    const rows = queryTxns(acc.id, req.query).reverse();
    const esc = (v) => {
      let s = v == null ? '' : String(v);
      if (/^[=+\-@]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = ['Date,Type,Amount,Balance After,Counterparty Account,Description'];
    for (const t of rows) {
      lines.push([t.created_at, t.type, (t.amount / 100).toFixed(2), (t.balance_after / 100).toFixed(2),
        t.related_account_number, t.description].map(esc).join(','));
    }
    res.set('Content-Type', 'text/csv');
    res.set('Content-Disposition', `attachment; filename="statement-${acc.account_number}.csv"`);
    res.send(lines.join('\n') + '\n');
  }));

  // ---- errors ----
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

module.exports = { createApp };
