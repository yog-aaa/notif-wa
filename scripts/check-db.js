// Read-only check for both MySQL connections; never print credentials or row data.
const dotenv = require('dotenv');
const mysql = require('mysql2/promise');

dotenv.config({ path: '.env.local', quiet: true });
const required = ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE', 'SIAM_HOST', 'SIAM_USER', 'SIAM_PASSWORD'];
const missing = required.filter(name => process.env[name] === undefined || (name !== 'MYSQL_PASSWORD' && name !== 'SIAM_PASSWORD' && !process.env[name]));
if (missing.length) {
  console.error(`Variabel yang belum diisi: ${missing.join(', ')}`);
  process.exit(1);
}

async function check(label, options, query) {
  let connection;
  try {
    connection = await mysql.createConnection({ ...options, connectTimeout: 8000 });
    const [rows] = await connection.query(query);
    console.log(`${label}: koneksi dan query berhasil`);
    return rows;
  } catch (error) {
    console.error(`${label}: gagal (${error.code || error.name})`);
    process.exitCode = 1;
    return null;
  } finally {
    if (connection) await connection.end();
  }
}

async function main() {
  const platform = await check('MySQL platform', {
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
  }, "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('applications','panel_sessions','jobs','recipients','delivery_attempts')");
  if (platform) {
    const found = new Set(platform.map(row => row.TABLE_NAME));
    const missingTables = ['applications', 'panel_sessions', 'jobs', 'recipients', 'delivery_attempts'].filter(name => !found.has(name));
    console.log(missingTables.length ? `Skema platform belum lengkap: ${missingTables.join(', ')}` : 'Skema platform: lengkap');
    if (missingTables.length) process.exitCode = 1;
  }

  await check('MySQL SIAM', {
    host: process.env.SIAM_HOST,
    port: Number(process.env.SIAM_PORT || 3306),
    user: process.env.SIAM_USER,
    password: process.env.SIAM_PASSWORD,
    database: process.env.SIAM_DATABASE || 'siam',
  }, 'SELECT id, email, password, akses FROM users LIMIT 0');
}

main().catch(error => { console.error(`Pemeriksaan gagal (${error.code || error.name})`); process.exitCode = 1; });
