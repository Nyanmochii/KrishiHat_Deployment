// validate.js - input checks. Every function returns clean values or throws HttpError(400).
// Rules mirror the V3 prototype so the website and the API agree.

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => { throw new HttpError(400, m); };

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const normPhone = (v) => str(v).replace(/[-\s]/g, '');
const normEmail = (v) => str(v).toLowerCase();
const posNum = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const id = (v) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) bad('Invalid id.'); return n; };

function register(b = {}) {
  const name = str(b.name), phone = normPhone(b.phone), email = normEmail(b.email);
  const password = typeof b.password === 'string' ? b.password : '';
  const district = str(b.district);
  if (name.length < 3) bad('Enter your full name.');
  if (!/^01\d{9}$/.test(phone)) bad('Enter a valid phone number, like 01712-345678.');
  if (!/^\S+@\S+\.\S+$/.test(email)) bad('Enter a valid email address.');
  if (password.length < 6) bad('The password needs at least 6 characters.');
  if (password.length > 72) bad('The password is too long (max 72 characters).');
  if (!district) bad('Select your district.');
  // Admin accounts can never be self-registered.
  const role = b.role === 'officer' ? 'officer' : 'farmer';
  return { name, phone, email, password, district, role };
}

function login(b = {}) {
  const key = str(b.login).toLowerCase().replace(/[-\s]/g, '');
  const password = typeof b.password === 'string' ? b.password : '';
  if (!key || !password) bad('Enter your email or phone and your password.');
  return { key, password };
}

function price(b = {}) {
  const crop = str(b.crop), market = str(b.market), district = str(b.district), value = posNum(b.price);
  if (!crop || !market || !district || !value) bad('Fill in every price field.');
  return { crop, market, district, price: value };
}

function alert(b = {}) {
  const value = posNum(b.value);
  if (!value) bad('Enter a price.');
  const direction = b.direction === 'below' ? 'below' : 'above';
  const crop = str(b.crop);
  if (!crop) bad('Choose a crop.');
  return { crop, direction, value, district: str(b.district) };
}

function article(b = {}) {
  const title = str(b.title), body = str(b.body);
  if (!title || !body) bad('Add a title and the guide text.');
  return { title, body, crop: str(b.crop) || 'General', season: str(b.season) || 'All year' };
}

function question(b = {}) {
  const title = str(b.title), body = str(b.body);
  if (!title || !body) bad('Add a title and describe the problem.');
  let image = typeof b.image === 'string' ? b.image : '';
  if (image) {
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image)) bad('The photo must be a JPEG image.');
    if (image.length > 150000) bad('The photo is too large.');
  }
  return { title, body, crop: str(b.crop) || 'General', image };
}

function answer(b = {}) {
  const body = str(b.body);
  if (!body) bad('Write an answer first.');
  return { body };
}

function crop(b = {}) {
  const area = posNum(b.area), sow = str(b.sow), harvest = str(b.harvest);
  if (!area || !isDate(sow) || !isDate(harvest)) bad('Add area, sowing and harvest dates.');
  return { crop: str(b.crop), area, sow, harvest, note: str(b.note) };
}

function office(b = {}) {
  const name = str(b.name);
  if (!name) bad('Enter the office name.');
  return { name, district: str(b.district), address: str(b.address), phone: str(b.phone), email: str(b.email), hours: str(b.hours) };
}

function announcement(b = {}) {
  const text = str(b.text);
  if (!text) bad('Write a notice first.');
  return { text };
}

module.exports = { HttpError, id, register, login, price, alert, article, question, answer, crop, office, announcement };
