// common.js — shared by every backend module: Express/JWT helpers, database handle, auth + role guards.
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const db = require('../db');

const SECRET = process.env.JWT_SECRET || 'change-this-secret';
const ROLES = ['farmer', 'buyer', 'expert', 'supplier', 'ngo']; // 'admin' accounts are never self-registered
const fail = (res, code, msg) => res.status(code).json({ error: msg });
const publicUser = (u) => {
  if (!u) return u;
  const { password_hash, ...r } = u;
  return r;
};
const sign = (u) => jwt.sign({ id: u.id, role: u.role }, SECRET, { expiresIn: '7d' });
const phoneOk = (p) => /^(\+?88)?01\d{9}$/.test(p || '');
const passOk = (p) => !!p && p.length >= 8 && /\d/.test(p) && /[a-zA-Z]/.test(p);

async function auth(req, res, next) {
  try {
    const raw = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const p = jwt.verify(raw, SECRET);
    const u = await db.get('SELECT * FROM users WHERE id=?', [p.id]);
    if (!u) return fail(res, 401, 'Account not found. Please log in again.');
    if (u.status !== 'active') return fail(res, 403, 'Your account is suspended. Please contact admin.');
    req.user = u;
    next();
  } catch {
    fail(res, 401, 'Please log in to continue.');
  }
}
const allow = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : fail(res, 403, 'You do not have permission for this action.');

const num = (v, min, max) => { if (v === '' || v == null) return null; const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : null; };
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch((e) => { console.error(e); fail(res, 500, 'Something went wrong. Please try again.'); });

module.exports = { express, cors, bcrypt, jwt, rateLimit, db, SECRET, ROLES, fail, publicUser, sign, phoneOk, passOk, auth, allow, num, wrap };
