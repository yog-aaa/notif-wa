const mysql = require('mysql2/promise');
const config = require('./config');

const db = mysql.createPool({ ...config.mysql, waitForConnections: true, connectionLimit: 5, timezone: 'Z' });
const siam = mysql.createPool({ ...config.siam, waitForConnections: true, connectionLimit: 3 });

async function transaction(fn) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

module.exports = { db, siam, transaction };
