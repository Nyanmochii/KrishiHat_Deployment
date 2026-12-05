// data.js - demo / starter data for a fresh database (same content as the V3 prototype).
// Run once after creating the tables:   npm run seed
require('dotenv').config();
const store = require('./store');
const { hashPassword } = require('./auth');

const DAY = 864e5;
const isoDay = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);

const USERS = [
  { name: 'Rahim Uddin',      role: 'farmer',  district: 'Pabna',  phone: '01712345678', email: 'rahim@example.com',   password: 'demo123' },
  { name: 'Karim Mia',        role: 'farmer',  district: 'Bogura', phone: '01711223344', email: 'karim@example.com',   password: 'demo123' },
  { name: 'Dr. Salma Khatun', role: 'officer', district: 'Dhaka',  phone: '01715556677', email: 'salma@example.com',   password: 'demo123' },
  { name: 'Nasrin Akter',     role: 'admin',   district: 'Dhaka',  phone: '01800000000', email: 'admin@krishihat.com', password: 'admin123' }
];

const PRICES = [
  ['Rice (Paddy)', 'Shaheb Bazar',   'Rajshahi',   [52, 53, 54, 55, 55, 57, 58]],
  ['Rice (Paddy)', 'Bogura Hat',     'Bogura',     [50, 52, 52, 53, 54, 55, 56]],
  ['Tomato',       'Bogura Hat',     'Bogura',     [40, 42, 46, 50, 49, 48, 45]],
  ['Potato',       'Mawa Bazar',     'Munshiganj', [28, 28, 29, 30, 30, 30, 30]],
  ['Onion',        'Pabna Bazar',    'Pabna',      [70, 69, 68, 66, 65, 64, 62]],
  ['Onion',        'Karwan Bazar',   'Dhaka',      [74, 73, 72, 70, 69, 68, 66]],
  ['Brinjal',      'Faridpur Bazar', 'Faridpur',   [35, 36, 37, 38, 39, 40, 40]],
  ['Green Chili',  'Comilla Bazar',  'Comilla',    [48, 50, 52, 54, 53, 55, 55]]
];

const ARTICLES = [
  ['Preparing a healthy seedbed for Boro rice', 'Rice (Boro)', 'Winter', 'Choose a raised, well-drained plot, level it and mix in well-rotted compost. Soak seed for 24 hours, then keep it moist until it sprouts. Ask your upazila agriculture office for the recommended variety and seed rate.'],
  ['Spotting late blight in potato', 'Potato', 'Winter', 'Look for dark, water-soaked spots on leaves that spread fast in cool, humid weather. Remove badly infected plants and avoid watering over the leaves. Ask an agriculture officer for the right fungicide and dose.'],
  ['Using fertilizer in the right amount', 'General', 'All year', 'More fertilizer does not always mean more crop. Split nitrogen into two or three applications and avoid applying just before heavy rain. Follow the dose from your local agriculture office.'],
  ['Saving water in vegetable fields', 'Tomato', 'Dry season', 'Water early in the morning, apply water near the roots and cover the soil with straw to keep moisture. Check the soil with your finger before you irrigate.'],
  ['Storing onions after harvest', 'Onion', 'Spring', 'Cure onions in a shaded, airy place for one to two weeks until the necks dry. Store them in a cool, dry room on racks and check every week.']
];

const OFFICE_DISTRICTS = ['Dhaka', 'Rajshahi', 'Bogura', 'Pabna', 'Khulna', 'Sylhet', 'Comilla', 'Mymensingh'];

async function seed() {
  if ((await store.countUsers()) > 0) {
    console.log('Database already has users. Seed skipped (empty the tables first if you want to re-seed).');
    return false;
  }
  const ids = {};
  for (const u of USERS) {
    const row = await store.createUser({ ...u, passwordHash: await hashPassword(u.password) });
    ids[u.email] = row.id;
  }
  const rahim = ids['rahim@example.com'], karim = ids['karim@example.com'], salma = ids['salma@example.com'];

  for (const [crop, market, district, history] of PRICES) {
    await store.insertPriceRaw({ crop, market, district, history, updated_at: new Date(Date.now() - DAY).toISOString() });
  }
  for (const a of [...ARTICLES].reverse()) {
    await store.addArticle(salma, { title: a[0], crop: a[1], season: a[2], body: a[3] });
  }
  await store.addCrop(rahim, { crop: 'Rice (Boro)', area: 30, sow: isoDay(-20), harvest: isoDay(6), note: 'Seedbed ready' });

  const q1 = await store.addQuestion(rahim, { crop: 'Potato', title: 'Brown spots on potato leaves', body: 'Spots appeared after two days of rain. What should I do?', image: '' });
  await store.addAnswer(q1.id, salma, 'This may be late blight, common in cool, humid weather. Remove badly infected plants, avoid watering the leaves and contact your upazila agriculture office for the right fungicide and dose.');
  await store.setQuestionStatus(q1.id, 'answered');
  await store.addQuestion(karim, { crop: 'Rice (Boro)', title: 'Best seed rate per decimal?', body: 'I am planning my Boro seedbed and want to be sure about the seed rate.', image: '' });

  await store.notify(rahim, 'Dr. Salma Khatun answered your question: Brown spots on potato leaves');
  await store.addAnnouncement('Heavy rain is expected in northern districts this week. Harvest early where you can.');

  for (const d of OFFICE_DISTRICTS) {
    await store.addOffice({
      name: 'District Agricultural Extension Office, ' + d, district: d, address: 'Office of the Deputy Director, ' + d + ' Sadar',
      phone: '01700-0000' + (10 + OFFICE_DISTRICTS.indexOf(d)), email: 'dae.' + d.toLowerCase() + '@example.com', hours: 'Sun to Thu, 9:00 am to 5:00 pm'
    });
  }
  console.log('Seed complete: 4 demo users, prices, guides, questions, offices and an announcement.');
  return true;
}

module.exports = { USERS, PRICES, ARTICLES, OFFICE_DISTRICTS, seed };

if (require.main === module && process.argv.includes('--seed')) {
  seed().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
}
