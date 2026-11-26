// Applies only the idempotent schema checked into this repository.
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');
const dotenv = require('dotenv');

dotenv.config({ path: ['.env.local', '.env'], quiet: true });
const config = require('../src/config');

async function main() {
  const connection = await mysql.createConnection({ ...config.mysql, multipleStatements: true });
  try {
    const sql = fs.readFileSync(path.join(__dirname, '../sql/schema.sql'), 'utf8');
    await connection.query(sql);
    console.log('Skema NADI ITG selesai diterapkan.');
  } finally {
    await connection.end();
  }
}

main().catch(error => {
  console.error(`Gagal menerapkan skema (${error.code || error.name}).`);
  process.exitCode = 1;
});
