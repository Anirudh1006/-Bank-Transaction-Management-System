# 🏦 Bank Transaction Management System





\


## 📌 Overview

A full-stack banking application designed to simulate real-world banking operations, including customer management, account creation, deposits, withdrawals, fund transfers and transaction monitoring.

Built with Node.js, Express.js and SQLite, the application focuses on backend architecture, database consistency, secure authentication, RESTful API development and reliable financial transaction processing.

## ✨ Key Features

### Authentication & Authorization

- JWT-based authentication with 8-hour token expiry.
- Secure password hashing using bcrypt.
- Role-based access control (RBAC).
- Separate administrator and customer permissions.
- Protected REST API endpoints.

### Account Management

- Customer registration and management.
- Savings and Current accounts.
- Unique 12-digit account numbers.
- Account activation, freezing and closure.
- Account balance management.

### Transaction Management

- Money deposits and withdrawals.
- Account-to-account fund transfers.
- Insufficient balance validation.
- Atomic database transactions.
- Automatic rollback on transaction failure.
- Transaction ledger with balance tracking.

### Transaction History

- Detailed transaction records.
- Date and transaction-type filtering.
- Downloadable CSV bank statements.
- Transaction audit trail.

### User Interface

- Responsive single-page application.
- Light and dark themes.
- Administrator and customer interfaces.

## 🛠️ Tech Stack

| Category          | Technology              |
| ----------------- | ----------------------- |
| Frontend          | HTML5, CSS3, JavaScript |
| Backend           | Node.js, Express.js     |
| Database          | SQLite                  |
| Authentication    | JSON Web Token (JWT)    |
| Password Security | bcryptjs                |
| API Architecture  | REST                    |
| Testing           | Node.js Test Runner     |
| Version Control   | Git & GitHub            |

## 🏗️ System Architecture

```text
Client (HTML, CSS, JavaScript)
              │
              ▼
       Express REST API
              │
              ▼
 Authentication & Authorization
              │
              ▼
     Banking Business Logic
              │
              ▼
    SQLite Database & Ledger
```

## ⚙️ Backend Engineering Highlights

- **Atomic Transactions:** Ensures that fund transfers either complete entirely or roll back on failure.
- **Integer-Based Money Handling:** Stores monetary values in paise to avoid floating-point precision errors.
- **Concurrency Management:** Uses SQLite `BEGIN IMMEDIATE` transactions to serialize write operations.
- **Database Integrity:** Enforces foreign keys, balance constraints and amount validation.
- **Transaction Ledger:** Maintains separate debit and credit records for fund transfers.
- **Server-Side Authorization:** Prevents unauthorized access to customer accounts.
- **Parameterized SQL Queries:** Helps prevent SQL injection attacks.

## 📂 Project Structure

```text
bank-txn-system/
│
├── public/
│   └── index.html
│
├── src/
│   ├── app.js
│   ├── db.js
│   └── server.js
│
├── test/
│   └── api.test.js
│
├── package.json
└── README.md
```

## 🚀 Getting Started

### Prerequisites

- Node.js v22.13 or higher
- npm
- Git

### 1. Clone the repository

```bash
git clone <your-repository-url>
cd bank-txn-system
```

### 2. Install dependencies

```bash
npm install
```

### 3. Start the application

```bash
npm start
```

Open the application in your browser:

```text
http://localhost:3000
```

## 🔧 Environment Configuration

| Variable         | Description            | Default          |
| ---------------- | ---------------------- | ---------------- |
| `PORT`           | Server port            | 3000             |
| `DB_FILE`        | SQLite database path   | bank.db          |
| `JWT_SECRET`     | JWT signing secret     | Development only |
| `ADMIN_USER`     | Administrator username | admin            |
| `ADMIN_PASSWORD` | Administrator password | admin123         |

### Windows PowerShell

```powershell
$env:PORT="3000"
$env:JWT_SECRET="your-strong-secret"
$env:ADMIN_PASSWORD="your-strong-password"
npm start
```

Administrator credentials are applied when the admin account is first created.

## 🔑 Demo Credentials

For local development only:

| Field    | Value    |
| -------- | -------- |
| Username | admin    |
| Password | admin123 |

**Important:** Change the default credentials before deploying the application.

## 📡 REST API Documentation

All protected endpoints require the following authorization header:

```http
Authorization: Bearer <token>
```

### Authentication

| Method | Endpoint             | Description       |
| ------ | -------------------- | ----------------- |
| POST   | `/api/auth/register` | Register customer |
| POST   | `/api/auth/login`    | Authenticate user |

### Customers

| Method | Endpoint             | Description     |
| ------ | -------------------- | --------------- |
| GET    | `/api/customers`     | List customers  |
| POST   | `/api/customers`     | Create customer |
| PUT    | `/api/customers/:id` | Update customer |

### Accounts

| Method | Endpoint                   | Description           |
| ------ | -------------------------- | --------------------- |
| GET    | `/api/accounts`            | Retrieve accounts     |
| POST   | `/api/accounts`            | Create account        |
| GET    | `/api/accounts/:id`        | Get account details   |
| PATCH  | `/api/accounts/:id/status` | Update account status |

### Transactions

| Method | Endpoint                          | Description         |
| ------ | --------------------------------- | ------------------- |
| POST   | `/api/transactions/deposit`       | Deposit money       |
| POST   | `/api/transactions/withdraw`      | Withdraw money      |
| POST   | `/api/transactions/transfer`      | Transfer funds      |
| GET    | `/api/accounts/:id/transactions`  | Transaction history |
| GET    | `/api/accounts/:id/statement.csv` | Download statement  |

### HTTP Status Codes

| Status | Description        |
| ------ | ------------------ |
| 400    | Invalid request    |
| 401    | Unauthorized       |
| 403    | Forbidden          |
| 404    | Resource not found |
| 409    | Resource conflict  |
| 422    | Insufficient funds |

## 🗄️ Database Design

```mermaid
erDiagram
    CUSTOMERS ||--o{ USERS : has
    CUSTOMERS ||--o{ ACCOUNTS : owns
    ACCOUNTS ||--o{ TRANSACTIONS : records
```

### Account Types

- SAVINGS
- CURRENT

### Account Status

- ACTIVE
- FROZEN
- CLOSED

### Transaction Types

- DEPOSIT
- WITHDRAWAL
- TRANSFER_IN
- TRANSFER_OUT

## 🧪 Testing

Run the automated API test suite:

```bash
npm test
```

Test coverage includes:

- Authentication and authorization.
- Deposit and withdrawal operations.
- Insufficient balance rejection.
- Transaction validation.
- Fund transfers and rollback.
- Customer data isolation.
- Account status restrictions.
- Transaction history and CSV exports.

## 🔒 Security Implementation

- bcrypt password hashing.
- JWT authentication with expiration.
- Role-based access control.
- Account ownership validation.
- Parameterized SQL queries.
- Server-side input validation.
- XSS-safe rendering.
- CSV formula injection protection.

## 📈 Future Improvements

- [ ] Transaction history pagination
- [ ] Idempotency keys for payment requests
- [ ] Password reset functionality
- [ ] Daily transaction limits
- [ ] Savings account interest calculation
- [ ] PDF bank statements
- [ ] API rate limiting
- [ ] Docker containerization
- [ ] CI/CD pipeline

## 🤝 Contributing

Contributions, issues and feature requests are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Implement your changes.
4. Run the automated tests.
5. Submit a pull request.

## ⚠️ Disclaimer

This project is developed for educational and demonstration purposes. It simulates banking operations and is not intended to process real financial transactions or serve as a production banking platform.

## 👨‍💻 Author

**Anirudh Kumar Thakur**

Backend Developer | Computer Science Engineering Student

- GitHub: [Anirudh1006](https://github.com/Anirudh1006)
- LinkedIn: [Anirudh Kumar Thakur](https://linkedin.com/in/anirudh1010/)

## 📄 License

This project is intended to be released under the MIT License.

---

⭐ If you find this project useful, consider giving it a star on GitHub.

