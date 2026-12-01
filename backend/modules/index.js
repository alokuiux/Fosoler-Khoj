const Registration = require('./Registration.js');
const Profile = require('./Profile.js');
const CropListing = require('./CropListing.js');
const RoleDashboard = require('./RoleDashboard.js');
const Orders = require('./Orders.js');
const Weather = require('./Weather.js');
const IoTMonitoring = require('./IoTMonitoring.js');
const Advisory = require('./Advisory.js');
const InputStore = require('./InputStore.js');
const MarketPrices = require('./MarketPrices.js');
const LivePrices = require('./LivePrices.js');
const AdminReports = require('./AdminReports.js');
const NGOPrograms = require('./NGOPrograms.js');
const LoanSupport = require('./LoanSupport.js');
const NGOHub = require('./NGOHub.js');

function mountAll(app) {
  Registration(app);
  Profile(app);
  CropListing(app);
  RoleDashboard(app);
  Orders(app);
  Weather(app);
  IoTMonitoring(app);
  Advisory(app);
  InputStore(app);
  MarketPrices(app);
  LivePrices(app);
  AdminReports(app);
  NGOPrograms(app);
  LoanSupport(app);
  NGOHub(app);
}

async function allowNgoRole(pool) {
  const [rows] = await pool.query("SELECT COLUMN_TYPE AS t FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='role'");
  if (rows[0] && !/'ngo'/.test(rows[0].t)) {
    await pool.query("ALTER TABLE users MODIFY role ENUM('farmer','buyer','expert','supplier','admin','ngo') NOT NULL");
    console.log("users.role now also accepts 'ngo' (existing users unchanged)");
  }
}

async function addColumnIfMissing(pool, table, column, ddl) {
  const [rows] = await pool.query('SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?', [table, column]);
  if (!rows.length) { await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`); console.log(`${table}.${column} added`); }
}

async function ensureTables(pool) {
  await allowNgoRole(pool);
  const all = [...IoTMonitoring.tables, ...Advisory.tables, ...InputStore.tables, ...MarketPrices.tables, ...LivePrices.tables, ...NGOPrograms.tables, ...LoanSupport.tables, ...AdminReports.tables, ...NGOHub.tables];
  for (const sql of all) await pool.query(sql);
  await addColumnIfMissing(pool, 'ngo_programs', 'online_link', 'VARCHAR(300) NULL AFTER venue');
  await addColumnIfMissing(pool, 'ngo_profiles', 'org_type', "VARCHAR(30) NOT NULL DEFAULT 'ngo' AFTER reg_no");
  await addColumnIfMissing(pool, 'market_prices', 'available_quantity', 'DECIMAL(14,2) NOT NULL DEFAULT 0 AFTER price');
  const mpCount = await pool.query('SELECT COUNT(*) AS n FROM market_prices');
  if (Number(mpCount[0][0]?.n || 0) === 0) {
    const rows = MarketPrices.sampleRows(null);
    const sql = 'INSERT INTO market_prices(crop_name,market_name,district,price,available_quantity,unit,price_date,source,created_by) VALUES ?';
    await pool.query(sql, [rows]);
    console.log(`Seeded ${rows.length} realistic sample market-price records for Module 3`);
  }
  await LivePrices.seed(pool);
  await IoTMonitoring.seed(pool);
}

module.exports = { mountAll, ensureTables };
