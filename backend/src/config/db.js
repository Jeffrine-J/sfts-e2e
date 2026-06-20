/**
 * db.js — PostgreSQL connection pool
 * Uses the `pg` library with connection string from environment.
 */
"use strict";

const { Pool } = require("pg");

const pool = new Pool({
  connectionString: process.env.DB_URL,
  host:     process.env.POSTGRES_HOST || "localhost",
  port:     parseInt(process.env.POSTGRES_PORT) || 5432,
  database: process.env.POSTGRES_DB   || "sfts_db",
  user:     process.env.POSTGRES_USER  || "sfts",
  password: process.env.POSTGRES_PASSWORD,
  max: 20,                     // max pool size
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  ssl: process.env.DB_SSL === "true"
    ? { rejectUnauthorized: false }
    : false,
});

pool.on("error", (err) => {
  console.error("[DB] Unexpected pool error:", err.message);
});

/**
 * Execute a parameterized SQL query.
 * @param {string} text - SQL query string with $1, $2 … placeholders.
 * @param {Array}  params - Parameter values.
 * @returns {Promise<import('pg').QueryResult>}
 */
const query = (text, params) => pool.query(text, params);

module.exports = { pool, query };
