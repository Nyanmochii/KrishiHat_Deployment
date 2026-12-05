// store.js - the only file that talks to Supabase. Everything returned from here is already
// shaped the way the website (client/js/app.js) expects, so index.js stays simple.
const { createClient } = require('@supabase/supabase-js');

let db = null;
function client() {
  if (db) return db;
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (see .env.example).');
  db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return db;
}
const setClient = (c) => { db = c; }; // used by the automated tests

const must = ({ data, error }) => {
  if (error) { const e = new Error(error.message || 'Database error'); e.db = error; throw e; }
  return data;
};
const ms = (t) => new Date(t).getTime();
const DAY = 864e5;

// ---------- row -> website shape ----------
const mPrice = (r) => ({ id: r.id, crop: r.crop, mkt: r.market, dist: r.district, h: (r.history || []).map(Number), at: ms(r.updated_at) });
const mArticle = (r) => ({ id: r.id, title: r.title, crop: r.crop, season: r.season, body: r.body, by: r.author_id });
const mOffice = (r) => ({ id: r.id, name: r.name, dist: r.district, addr: r.address, ph: r.phone, em: r.email, hrs: r.hours });
const mAnn = (r) => ({ id: r.id, t: r.text, at: ms(r.created_at) });
const mNote = (r) => ({ id: r.id, u: r.user_id, t: r.text, at: ms(r.created_at), r: r.read ? 1 : 0 });
const mAlert = (r) => ({ id: r.id, u: r.user_id, crop: r.crop, dir: r.direction, val: Number(r.value), dist: r.district || '' });
const mCrop = (r) => ({ id: r.id, u: r.user_id, crop: r.crop, area: String(r.area), sow: r.sow_date, harv: r.harvest_date, note: r.note || '' });
const mUser = (r) => ({ id: r.id, name: r.name, role: r.role, st: r.active ? 1 : 0, dist: r.district, ph: r.phone, em: r.email });

// ---------- users ----------
const getUserById = async (id) => must(await client().from('users').select('*').eq('id', id).maybeSingle());
async function findUserByLogin(key) {
  const byEmail = must(await client().from('users').select('*').eq('email', key).maybeSingle());
  return byEmail || must(await client().from('users').select('*').eq('phone', key).maybeSingle());
}
const userExists = async (email, phone) =>
  !!(must(await client().from('users').select('id').eq('email', email).maybeSingle()) ||
     must(await client().from('users').select('id').eq('phone', phone).maybeSingle()));
const countUsers = async () => must(await client().from('users').select('id')).length;
const createUser = async (u) => must(await client().from('users').insert({
  name: u.name, role: u.role, district: u.district, phone: u.phone, email: u.email, password_hash: u.passwordHash, active: u.active !== false
}).select().single());
const listUsers = async () => must(await client().from('users').select('*').order('id', { ascending: true })).map(mUser);
const setUserActive = async (id, active) => must(await client().from('users').update({ active }).eq('id', id).select().single());
const setBookmarks = async (id, list) => must(await client().from('users').update({ bookmarks: list }).eq('id', id).select().single());
async function people(ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return {};
  const rows = must(await client().from('users').select('id,name,role').in('id', list));
  return Object.fromEntries(rows.map((r) => [r.id, { id: r.id, name: r.name, role: r.role }]));
}
const idsByRole = async (role) => must(await client().from('users').select('id').eq('role', role).eq('active', true)).map((r) => r.id);
const allActiveIds = async () => must(await client().from('users').select('id').eq('active', true)).map((r) => r.id);

// ---------- prices ----------
const listPrices = async () => must(await client().from('prices').select('*').order('id', { ascending: true })).map(mPrice);
const insertPriceRaw = async (r) => must(await client().from('prices').insert(r));
async function savePrice({ crop, market, district, price }) {
  const found = must(await client().from('prices').select('*').eq('crop', crop).eq('market', market).eq('district', district).maybeSingle());
  if (found) {
    const history = [...(found.history || []).map(Number), price].slice(-7);
    return mPrice(must(await client().from('prices').update({ history, updated_at: new Date().toISOString() }).eq('id', found.id).select().single()));
  }
  return mPrice(must(await client().from('prices').insert({ crop, market, district, history: [price, price] }).select().single()));
}

// ---------- price alerts ----------
const listAlerts = async (userId) => must(await client().from('price_alerts').select('*').eq('user_id', userId).order('id', { ascending: true })).map(mAlert);
const addAlert = async (userId, a) => mAlert(must(await client().from('price_alerts').insert({
  user_id: userId, crop: a.crop, direction: a.direction, value: a.value, district: a.district
}).select().single()));
const removeAlert = async (id, userId) => must(await client().from('price_alerts').delete().eq('id', id).eq('user_id', userId));
async function alertsMatching(crop, district, value) {
  const rows = must(await client().from('price_alerts').select('*').eq('crop', crop)).map(mAlert);
  return rows.filter((a) => (!a.dist || a.dist === district) && (a.dir === 'above' ? value >= a.val : value <= a.val));
}

// ---------- articles ----------
const listArticles = async () => must(await client().from('articles').select('*').order('created_at', { ascending: false }).order('id', { ascending: false })).map(mArticle);
const addArticle = async (authorId, a) => mArticle(must(await client().from('articles').insert({
  title: a.title, crop: a.crop, season: a.season, body: a.body, author_id: authorId
}).select().single()));

// ---------- questions and answers ----------
async function listQuestions(userId) {
  let q = client().from('questions').select('*');
  if (userId) q = q.eq('user_id', userId);
  const qs = must(await q.order('created_at', { ascending: false }).order('id', { ascending: false }));
  if (!qs.length) return [];
  const ans = must(await client().from('answers').select('*').in('question_id', qs.map((x) => x.id)).order('id', { ascending: true }));
  return qs.map((x) => ({
    id: x.id, u: x.user_id, crop: x.crop, title: x.title, body: x.body, img: x.image || '', st: x.status, at: ms(x.created_at),
    ans: ans.filter((a) => a.question_id === x.id).map((a) => ({ id: a.id, by: a.officer_id, t: a.body, v: a.helpful_by || [] }))
  }));
}
const getQuestion = async (id) => must(await client().from('questions').select('*').eq('id', id).maybeSingle());
const addQuestion = async (userId, q) => must(await client().from('questions').insert({
  user_id: userId, crop: q.crop, title: q.title, body: q.body, image: q.image, status: 'open'
}).select().single());
const setQuestionStatus = async (id, status) => must(await client().from('questions').update({ status }).eq('id', id));
const addAnswer = async (questionId, officerId, body) => must(await client().from('answers').insert({
  question_id: questionId, officer_id: officerId, body
}).select().single());
const getAnswer = async (id) => must(await client().from('answers').select('*').eq('id', id).maybeSingle());
const setHelpful = async (id, list) => must(await client().from('answers').update({ helpful_by: list }).eq('id', id));

// ---------- crops diary ----------
const listCrops = async (userId) => {
  let q = client().from('crops').select('*');
  if (userId) q = q.eq('user_id', userId);
  return must(await q.order('id', { ascending: true })).map(mCrop);
};
const addCrop = async (userId, c) => mCrop(must(await client().from('crops').insert({
  user_id: userId, crop: c.crop, area: c.area, sow_date: c.sow, harvest_date: c.harvest, note: c.note
}).select().single()));
const removeCrop = async (id, userId) => must(await client().from('crops').delete().eq('id', id).eq('user_id', userId));
// Harvest reminder: once per crop, when harvest is 7 days away or already past (same rule as the prototype).
async function harvestReminders(userId) {
  const rows = must(await client().from('crops').select('*').eq('user_id', userId).eq('warned', false));
  for (const c of rows) {
    const days = Math.ceil((new Date(c.harvest_date) - Date.now()) / DAY);
    if (days <= 7) {
      await notify(userId, `Your ${c.crop} harvest is due within 7 days.`);
      must(await client().from('crops').update({ warned: true }).eq('id', c.id));
    }
  }
}

// ---------- notifications ----------
const listNotes = async (userId) => must(await client().from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).order('id', { ascending: false })).map(mNote);
const notify = async (userId, text) => must(await client().from('notifications').insert({ user_id: userId, text }));
async function notifyMany(ids, text) {
  if (!ids.length) return;
  must(await client().from('notifications').insert(ids.map((id) => ({ user_id: id, text }))));
}
const markNotesRead = async (userId) => must(await client().from('notifications').update({ read: true }).eq('user_id', userId).eq('read', false));

// ---------- offices ----------
const listOffices = async () => must(await client().from('offices').select('*').order('id', { ascending: true })).map(mOffice);
const toOfficeRow = (o) => ({ name: o.name, district: o.district, address: o.address, phone: o.phone, email: o.email, hours: o.hours });
const addOffice = async (o) => mOffice(must(await client().from('offices').insert(toOfficeRow(o)).select().single()));
const updateOffice = async (id, o) => mOffice(must(await client().from('offices').update(toOfficeRow(o)).eq('id', id).select().single()));
const removeOffice = async (id) => must(await client().from('offices').delete().eq('id', id));

// ---------- announcements ----------
const listAnnouncements = async () => must(await client().from('announcements').select('*').order('created_at', { ascending: false }).order('id', { ascending: false })).map(mAnn);
const addAnnouncement = async (text) => mAnn(must(await client().from('announcements').insert({ text }).select().single()));
const removeAnnouncement = async (id) => must(await client().from('announcements').delete().eq('id', id));

// ---------- admin report ----------
const count = (rows, f) => Object.entries(rows.reduce((m, x) => ((m[f(x)] = (m[f(x)] || 0) + 1), m), {}));
async function report() {
  const users = must(await client().from('users').select('id,role'));
  const qs = must(await client().from('questions').select('id,crop,status'));
  const arts = must(await client().from('articles').select('id,crop'));
  const crops = must(await client().from('crops').select('id,crop'));
  return {
    farmers: users.filter((u) => u.role === 'farmer').length,
    questions: qs.length,
    answered: qs.filter((q) => q.status !== 'open').length,
    guides: arts.length,
    crops: crops.length,
    qByCrop: count(qs, (x) => x.crop),
    cropsByCrop: count(crops, (x) => x.crop),
    guidesByCrop: count(arts, (x) => x.crop)
  };
}

module.exports = {
  setClient, mUser,
  getUserById, findUserByLogin, userExists, countUsers, createUser, listUsers, setUserActive, setBookmarks, people, idsByRole, allActiveIds,
  listPrices, savePrice, insertPriceRaw, listAlerts, addAlert, removeAlert, alertsMatching,
  listArticles, addArticle,
  listQuestions, getQuestion, addQuestion, setQuestionStatus, addAnswer, getAnswer, setHelpful,
  listCrops, addCrop, removeCrop, harvestReminders,
  listNotes, notify, notifyMany, markNotesRead,
  listOffices, addOffice, updateOffice, removeOffice,
  listAnnouncements, addAnnouncement, removeAnnouncement, report
};
