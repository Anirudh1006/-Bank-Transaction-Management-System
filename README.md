# Bank Transaction Management System

A Node.js (22.13+) + Express + SQLite (built-in `node:sqlite`, no native build) application for managing customers, bank accounts and transactions, with role-based login and a built-in web UI.

## Run it

```bash
npm install
npm start          # http://localhost:3000
npm test           # 11 API tests
```

Default admin login: `admin` / `admin123`. Change it with `ADMIN_USER` and `ADMIN_PASSWORD` before the first run.
Customers can self-register from the login page.

| Env var | Purpose | Default |
|---|---|---|
| `PORT` | HTTP port | `3000` |
| `DB_FILE` | SQLite file | `bank.db` |
| `JWT_SECRET` | Token signing secret (**required** when `NODE_ENV=production`) | dev-only value |
| `ADMIN_USER` / `ADMIN_PASSWORD` | Seeded admin account | `admin` / `admin123` |

## Features

- **Accounts & customers**: admins create/edit customers, open accounts for anyone, freeze/activate/close accounts (closing requires a zero balance). Customers open and view their own accounts.
- **Transactions**: deposit, withdraw, and transfer between accounts by account number. No overdrafts; frozen/closed accounts are blocked. Each operation runs in a single SQLite transaction, so a failed transfer never leaves half-applied balances.
- **History & statements**: per-account history filtered by type and date range, plus CSV statement download.
- **Login & roles**: JWT auth (8h), bcrypt-hashed passwords, `admin` vs `customer`. Customers can only see and operate on their own accounts.

Money is stored as integer paise (never floats); amounts accept at most 2 decimal places.

## API

All routes except auth need `Authorization: Bearer <token>`.

| Method & path | Who | Description |
|---|---|---|
| `POST /api/auth/register` | public | `{username,password(≥8),name,email,phone?}` creates a customer login |
| `POST /api/auth/login` | public | returns `{token,user}` |
| `GET/POST /api/customers`, `PUT /api/customers/:id` | admin | manage customers |
| `GET /api/accounts` | any | admin: all, customer: own |
| `POST /api/accounts` | any | `{type, initialDeposit?, customerId (admin only)}` |
| `GET /api/accounts/:id` | owner/admin | account details |
| `PATCH /api/accounts/:id/status` | admin | `{status: ACTIVE｜FROZEN｜CLOSED}` |
| `POST /api/transactions/deposit` | owner/admin | `{accountId, amount, description?}` |
| `POST /api/transactions/withdraw` | owner/admin | `{accountId, amount, description?}` |
| `POST /api/transactions/transfer` | owner/admin | `{fromAccountId, toAccountNumber, amount, description?}` |
| `GET /api/accounts/:id/transactions?type=&from=&to=` | owner/admin | history (newest first) |
| `GET /api/accounts/:id/statement.csv?type=&from=&to=` | owner/admin | CSV statement |

## Project layout

```
src/db.js        schema + admin seed
src/app.js       Express app (auth, accounts, transactions)
src/server.js    entry point
public/index.html  single-page UI
test/api.test.js   API tests (node:test)
```

## Production notes

Set a strong `JWT_SECRET`, serve behind HTTPS, add rate limiting on `/api/auth/login`, and move off SQLite if you need multiple app instances.
