// index.js - KrishiHat V3 API (Express). Runs locally with `npm run dev` and on Vercel as one function.
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const store = require('./store');
const v = require('./validate');
const { HttpError } = v;
const auth = require('./auth');
const { requireAuth, requireRole } = auth;

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '300kb' }));

// CORS: same-origin needs none. CLIENT_URL may hold one or more comma-separated allowed origins.
const origins = (process.env.CLIENT_URL || '').split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({ origin: origins.length ? origins : false }));

app.use(auth.attachUser);

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Please wait a few minutes.' } });

const api = express.Router();

api.get('/health', (_req, res) => res.json({ ok: true, name: 'krishihat-server', version: '3.0.0' }));

// ---------------- Accounts ----------------
api.post('/auth/register', limiter, wrap(async (req, res) => {
  const d = v.register(req.body);
  if (await store.userExists(d.email, d.phone)) throw new HttpError(409, 'An account with this email or phone already exists.');
  const user = await store.createUser({ ...d, passwordHash: await auth.hashPassword(d.password) });
  res.status(201).json({ token: auth.signToken(user), user: auth.publicUser(user) });
}));

api.post('/auth/login', limiter, wrap(async (req, res) => {
  const { key, password } = v.login(req.body);
  const user = await store.findUserByLogin(key);
  if (!user || !(await auth.verifyPassword(password, user.password_hash))) throw new HttpError(401, 'Wrong email, phone or password.');
  if (!user.active) throw new HttpError(403, 'This account is deactivated. Contact the administrator.');
  await store.harvestReminders(user.id); // 7-day harvest reminder, once per crop
  res.json({ token: auth.signToken(user), user: auth.publicUser(user) });
}));

// ---------------- One call that returns everything the signed-in role may see ----------------
api.get('/state', wrap(async (req, res) => {
  const me = req.user || null;
  const [prices, articles, offices, ann] = await Promise.all([
    store.listPrices(), store.listArticles(), store.listOffices(), store.listAnnouncements()
  ]);
  const out = { prices, articles, offices, ann, people: {}, notes: [], alerts: [], crops: [], qs: [], users: [], report: null, me: null };
  const needNames = articles.map((a) => a.by);

  if (me) {
    out.me = auth.publicUser(me);
    out.notes = await store.listNotes(me.id);
    if (me.role === 'farmer') {
      [out.alerts, out.crops, out.qs] = await Promise.all([store.listAlerts(me.id), store.listCrops(me.id), store.listQuestions(me.id)]);
    } else if (me.role === 'officer') {
      out.qs = await store.listQuestions();
    } else if (me.role === 'admin') {
      [out.users, out.report] = await Promise.all([store.listUsers(), store.report()]);
    }
    out.qs.forEach((q) => { needNames.push(q.u); q.ans.forEach((a) => needNames.push(a.by)); });
  }
  out.people = await store.people(needNames);
  res.json(out);
}));

// ---------------- Market prices (Admin) ----------------
api.post('/prices', requireRole('admin'), wrap(async (req, res) => {
  const d = v.price(req.body);
  const row = await store.savePrice(d);
  const hits = await store.alertsMatching(d.crop, d.district, d.price);
  for (const a of hits) await store.notify(a.u, `${d.crop} is now ৳${d.price} per kg at ${d.market}, ${d.district}.`);
  res.status(201).json({ price: row, alertsSent: hits.length });
}));

// ---------------- Price alerts (Farmer) ----------------
api.post('/alerts', requireRole('farmer'), wrap(async (req, res) => {
  res.status(201).json({ alert: await store.addAlert(req.user.id, v.alert(req.body)) });
}));
api.delete('/alerts/:id', requireRole('farmer'), wrap(async (req, res) => {
  await store.removeAlert(v.id(req.params.id), req.user.id);
  res.json({ ok: true });
}));

// ---------------- Advisory library ----------------
api.post('/articles', requireRole('officer'), wrap(async (req, res) => {
  const d = v.article(req.body);
  const art = await store.addArticle(req.user.id, d);
  await store.notifyMany(await store.idsByRole('farmer'), 'New guide: ' + d.title);
  res.status(201).json({ article: art });
}));
api.post('/bookmarks/:articleId', requireRole('farmer'), wrap(async (req, res) => {
  const aid = v.id(req.params.articleId);
  const list = [...(req.user.bookmarks || [])];
  const i = list.indexOf(aid);
  i < 0 ? list.push(aid) : list.splice(i, 1);
  await store.setBookmarks(req.user.id, list);
  res.json({ bm: list });
}));

// ---------------- Ask an Expert ----------------
api.post('/questions', requireRole('farmer'), wrap(async (req, res) => {
  const d = v.question(req.body);
  const q = await store.addQuestion(req.user.id, d);
  await store.notifyMany(await store.idsByRole('officer'), `${req.user.name} asked: ${d.title}`);
  res.status(201).json({ id: q.id });
}));

api.post('/questions/:id/answers', requireRole('officer'), wrap(async (req, res) => {
  const q = await store.getQuestion(v.id(req.params.id));
  if (!q) throw new HttpError(404, 'Question not found.');
  if (q.status === 'closed') throw new HttpError(409, 'This question is closed.');
  const { body } = v.answer(req.body);
  await store.addAnswer(q.id, req.user.id, body);
  await store.setQuestionStatus(q.id, 'answered');
  await store.notify(q.user_id, `${req.user.name} answered your question: ${q.title}`);
  res.status(201).json({ ok: true });
}));

// Farmer marks an answer helpful: notifies the officer and closes the question (as in the prototype).
api.post('/questions/:id/helpful', requireRole('farmer'), wrap(async (req, res) => {
  const q = await store.getQuestion(v.id(req.params.id));
  if (!q || q.user_id !== req.user.id) throw new HttpError(404, 'Question not found.');
  const a = await store.getAnswer(v.id(req.body && req.body.answerId));
  if (!a || a.question_id !== q.id) throw new HttpError(404, 'Answer not found.');
  const list = a.helpful_by || [];
  if (!list.includes(req.user.id)) {
    await store.setHelpful(a.id, [...list, req.user.id]);
    await store.notify(a.officer_id, `${req.user.name} found your answer helpful.`);
  }
  await store.setQuestionStatus(q.id, 'closed');
  res.json({ ok: true });
}));

api.post('/questions/:id/close', requireRole('farmer'), wrap(async (req, res) => {
  const q = await store.getQuestion(v.id(req.params.id));
  if (!q || q.user_id !== req.user.id) throw new HttpError(404, 'Question not found.');
  await store.setQuestionStatus(q.id, 'closed');
  res.json({ ok: true });
}));

// ---------------- My Crops diary (Farmer) ----------------
api.post('/crops', requireRole('farmer'), wrap(async (req, res) => {
  res.status(201).json({ crop: await store.addCrop(req.user.id, v.crop(req.body)) });
}));
api.delete('/crops/:id', requireRole('farmer'), wrap(async (req, res) => {
  await store.removeCrop(v.id(req.params.id), req.user.id);
  res.json({ ok: true });
}));

// ---------------- Agricultural offices (everyone reads via /state, Admin manages) ----------------
api.post('/offices', requireRole('admin'), wrap(async (req, res) => {
  res.status(201).json({ office: await store.addOffice(v.office(req.body)) });
}));
api.put('/offices/:id', requireRole('admin'), wrap(async (req, res) => {
  res.json({ office: await store.updateOffice(v.id(req.params.id), v.office(req.body)) });
}));
api.delete('/offices/:id', requireRole('admin'), wrap(async (req, res) => {
  await store.removeOffice(v.id(req.params.id));
  res.json({ ok: true });
}));

// ---------------- Users (Admin) ----------------
api.patch('/users/:id/active', requireRole('admin'), wrap(async (req, res) => {
  const target = await store.getUserById(v.id(req.params.id));
  if (!target) throw new HttpError(404, 'User not found.');
  if (target.role === 'admin') throw new HttpError(403, 'Administrator accounts cannot be deactivated.');
  await store.setUserActive(target.id, !target.active);
  res.json({ active: !target.active });
}));

// ---------------- Announcements (Admin) ----------------
api.post('/announcements', requireRole('admin'), wrap(async (req, res) => {
  const { text } = v.announcement(req.body);
  const a = await store.addAnnouncement(text);
  await store.notifyMany(await store.allActiveIds(), 'Announcement: ' + text);
  res.status(201).json({ announcement: a });
}));
api.delete('/announcements/:id', requireRole('admin'), wrap(async (req, res) => {
  await store.removeAnnouncement(v.id(req.params.id));
  res.json({ ok: true });
}));

// ---------------- Notifications ----------------
api.post('/notifications/read', requireAuth, wrap(async (req, res) => {
  await store.markNotesRead(req.user.id);
  res.json({ ok: true });
}));

api.use((_req, _res, next) => next(new HttpError(404, 'Not found.')));
app.use('/api', api);

// Local convenience: when NOT on Vercel, also serve the website from ../client so one command runs everything.
const clientDir = path.join(__dirname, '..', 'client');
if (!process.env.VERCEL && fs.existsSync(clientDir)) app.use(express.static(clientDir));

// Central error handler: never leaks internals.
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large.' });
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

module.exports = app;

if (!process.env.VERCEL && require.main === module) {
  const port = process.env.PORT || 4000;
  app.listen(port, () => console.log(`KrishiHat server running at http://localhost:${port}`));
}
