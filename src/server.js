const { openDb } = require('./db');
const { createApp } = require('./app');

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.error('JWT_SECRET must be set in production');
  process.exit(1);
}

const db = openDb();
const port = process.env.PORT || 3000;
createApp(db).listen(port, () => {
  console.log(`Bank Transaction Management System running at http://localhost:${port}`);
  console.log('Default admin login: admin / admin123 (override with ADMIN_USER / ADMIN_PASSWORD)');
});
