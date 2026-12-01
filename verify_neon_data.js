const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('ERROR: DATABASE_URL environment variable is required.');
  process.exit(1);
}

async function verify() {
  const client = new Client({ connectionString });
  await client.connect();

  const snapshotPath = path.join(__dirname, 'backups', 'production_snapshot_verified_2026-11-30.json');
  const source = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));

  console.log('=== NEON POSTGRESQL VS SOURCE JSON AUDIT ===');

  // 1. Students Count & Check
  const studentsRes = await client.query('SELECT COUNT(*) FROM students');
  const pgStudentCount = parseInt(studentsRes.rows[0].count, 10);
  console.log('Students Count: Neon =', pgStudentCount, '| JSON =', source.students.length, '| Match:', pgStudentCount === source.students.length ? 'PASS' : 'FAIL');

  // 2. Payments Count & Sum
  const paymentsRes = await client.query('SELECT COUNT(*), SUM(amount) FROM payments');
  const pgPaymentCount = parseInt(paymentsRes.rows[0].count, 10);
  const pgTotalAmount = parseFloat(paymentsRes.rows[0].sum);

  const jsonTotalAmount = source.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  console.log('Payments Count: Neon =', pgPaymentCount, '| JSON =', source.payments.length, '| Match:', pgPaymentCount === source.payments.length ? 'PASS' : 'FAIL');
  console.log('Total Amount: Neon = Rs', pgTotalAmount.toLocaleString('en-IN'), '| JSON = Rs', jsonTotalAmount.toLocaleString('en-IN'), '| Match:', pgTotalAmount === jsonTotalAmount ? 'PASS' : 'FAIL');

  // 3. Van vs School Payments
  const vanRes = await client.query("SELECT COUNT(*), SUM(amount) FROM payments WHERE fee_categories::text LIKE '%Transport / Van Fees%'");
  const schoolRes = await client.query("SELECT COUNT(*), SUM(amount) FROM payments WHERE fee_categories::text LIKE '%School Academic Fees%'");

  const jsonVan = source.payments.filter(p => (p.feeCategories || []).includes('Transport / Van Fees'));
  const jsonSchool = source.payments.filter(p => (p.feeCategories || []).includes('School Academic Fees'));

  console.log('Van Payments Count: Neon =', parseInt(vanRes.rows[0].count, 10), '| JSON =', jsonVan.length, '| Match:', parseInt(vanRes.rows[0].count, 10) === jsonVan.length ? 'PASS' : 'FAIL');
  console.log('School Payments Count: Neon =', parseInt(schoolRes.rows[0].count, 10), '| JSON =', jsonSchool.length, '| Match:', parseInt(schoolRes.rows[0].count, 10) === jsonSchool.length ? 'PASS' : 'FAIL');

  // 4. Auxiliary Tables
  const structRes = await client.query('SELECT COUNT(*) FROM fee_structures');
  const areasRes = await client.query('SELECT COUNT(*) FROM transport_areas');
  console.log('Fee Structures Count: Neon =', parseInt(structRes.rows[0].count, 10), '| JSON =', source.feeStructures.length);
  console.log('Transport Areas Count: Neon =', parseInt(areasRes.rows[0].count, 10), '| JSON =', source.transportAreas.length);

  await client.end();
}

verify();
