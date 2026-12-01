const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('ERROR: DATABASE_URL environment variable is required.');
  process.exit(1);
}

async function migrate() {
  const client = new Client({ connectionString });
  await client.connect();
  console.log('Connected to Neon PostgreSQL successfully!');

  // Load verified production snapshot
  const snapshotPath = path.join(__dirname, 'backups', 'production_snapshot_verified_2026-11-30.json');
  const dbData = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));

  console.log(`Source data: ${dbData.students.length} students, ${dbData.payments.length} payments.`);

  try {
    await client.query('BEGIN');

    // 1. Create Tables
    console.log('Creating relational schema...');
    
    await client.query(`
      CREATE TABLE IF NOT EXISTS school_info (
        id SERIAL PRIMARY KEY,
        name TEXT,
        tagline TEXT,
        affiliation TEXT,
        address TEXT,
        phone TEXT,
        email TEXT,
        academic_year TEXT
      );

      CREATE TABLE IF NOT EXISTS fee_structures (
        grade VARCHAR(50) PRIMARY KEY,
        tuition_fee NUMERIC DEFAULT 0,
        term_fee NUMERIC DEFAULT 0,
        exam_fee NUMERIC DEFAULT 0,
        lab_fee NUMERIC DEFAULT 0,
        library_fee NUMERIC DEFAULT 0,
        sports_fee NUMERIC DEFAULT 0,
        total_fee NUMERIC DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS transport_areas (
        id VARCHAR(50) PRIMARY KEY,
        place_name TEXT NOT NULL,
        monthly_fee NUMERIC DEFAULT 0,
        yearly_fee NUMERIC DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS fee_columns (
        key VARCHAR(50) PRIMARY KEY,
        name TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS table_headings (
        id SERIAL PRIMARY KEY,
        headings JSONB DEFAULT '{}'::jsonb
      );

      CREATE TABLE IF NOT EXISTS whatsapp_logs (
        id SERIAL PRIMARY KEY,
        student_id VARCHAR(50),
        student_name TEXT,
        parent_name TEXT,
        contact TEXT,
        amount_due NUMERIC DEFAULT 0,
        mode TEXT,
        sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS students (
        id VARCHAR(50) PRIMARY KEY,
        roll_no TEXT,
        card_no TEXT,
        name TEXT NOT NULL,
        grade VARCHAR(50) NOT NULL,
        section VARCHAR(20) DEFAULT 'A',
        parent_name TEXT,
        father_name TEXT,
        dob TEXT,
        contact TEXT,
        email TEXT,
        address TEXT,
        boarding_area TEXT,
        transport_opted BOOLEAN DEFAULT FALSE,
        transport_type TEXT,
        transport_monthly_fee NUMERIC DEFAULT 0,
        transport_fee NUMERIC DEFAULT 0,
        concession NUMERIC DEFAULT 0,
        academic_year TEXT,
        custom_school_fee NUMERIC,
        custom_paid_amount NUMERIC
      );

      CREATE TABLE IF NOT EXISTS payments (
        id SERIAL PRIMARY KEY,
        receipt_no VARCHAR(50) NOT NULL,
        student_id VARCHAR(50) NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        student_name TEXT,
        grade VARCHAR(50),
        date DATE NOT NULL,
        term TEXT,
        fee_categories JSONB DEFAULT '[]'::jsonb,
        amount NUMERIC NOT NULL,
        payment_method TEXT,
        transaction_id TEXT,
        remarks TEXT,
        received_by TEXT,
        boarding_area TEXT,
        transport_payment_mode TEXT,
        transport_month TEXT,
        transport_fee NUMERIC DEFAULT 0,
        transport_opted BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_payments_student_id ON payments(student_id);
      CREATE INDEX IF NOT EXISTS idx_payments_receipt_no ON payments(receipt_no);
      CREATE INDEX IF NOT EXISTS idx_students_grade ON students(grade);
    `);

    // 2. Clear existing tables for fresh idempotent sync
    console.log('Clearing any previous temporary staging data...');
    await client.query('TRUNCATE payments, students, fee_structures, transport_areas, fee_columns, school_info, whatsapp_logs RESTART IDENTITY CASCADE');

    // 3. Migrate School Info
    if (dbData.schoolInfo) {
      const s = dbData.schoolInfo;
      await client.query(
        `INSERT INTO school_info (name, tagline, affiliation, address, phone, email, academic_year)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [s.name, s.tagline, s.affiliation, s.address, s.phone, s.email, s.academicYear]
      );
    }

    // 4. Migrate Fee Structures
    for (const f of (dbData.feeStructures || [])) {
      await client.query(
        `INSERT INTO fee_structures (grade, tuition_fee, term_fee, exam_fee, lab_fee, library_fee, sports_fee, total_fee)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (grade) DO UPDATE SET
           tuition_fee = EXCLUDED.tuition_fee,
           term_fee = EXCLUDED.term_fee,
           exam_fee = EXCLUDED.exam_fee,
           lab_fee = EXCLUDED.lab_fee,
           library_fee = EXCLUDED.library_fee,
           sports_fee = EXCLUDED.sports_fee,
           total_fee = EXCLUDED.total_fee`,
        [f.grade, f.tuitionFee || 0, f.termFee || 0, f.examFee || 0, f.labFee || 0, f.libraryFee || 0, f.sportsFee || 0, f.totalFee || 0]
      );
    }

    // 5. Migrate Transport Areas
    for (const a of (dbData.transportAreas || [])) {
      await client.query(
        `INSERT INTO transport_areas (id, place_name, monthly_fee, yearly_fee)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET
           place_name = EXCLUDED.place_name,
           monthly_fee = EXCLUDED.monthly_fee,
           yearly_fee = EXCLUDED.yearly_fee`,
        [a.id, a.placeName, a.monthlyFee || 0, a.yearlyFee || 0]
      );
    }

    // 6. Migrate Fee Columns
    for (const c of (dbData.feeColumns || [])) {
      await client.query(
        `INSERT INTO fee_columns (key, name)
         VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET name = EXCLUDED.name`,
        [c.key, c.name]
      );
    }

    // 7. Migrate Table Headings
    if (dbData.tableHeadings) {
      await client.query(
        `INSERT INTO table_headings (headings) VALUES ($1)`,
        [JSON.stringify(dbData.tableHeadings)]
      );
    }

    // 8. Migrate Students (Batch)
    console.log(`Migrating ${dbData.students.length} students...`);
    for (const st of dbData.students) {
      await client.query(
        `INSERT INTO students (
           id, roll_no, card_no, name, grade, section, parent_name, father_name, dob, contact,
           email, address, boarding_area, transport_opted, transport_type,
           transport_monthly_fee, transport_fee, concession, academic_year,
           custom_school_fee, custom_paid_amount
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
        [
          st.id, st.rollNo, st.cardNo, st.name, st.grade, st.section || 'A',
          st.parentName, st.fatherName, st.dob, st.contact, st.email, st.address,
          st.boardingArea, Boolean(st.transportOpted), st.transportType,
          st.transportMonthlyFee || 0, st.transportFee || 0, st.concession || 0,
          st.academicYear, st.customSchoolFee !== undefined ? st.customSchoolFee : null,
          st.customPaidAmount !== undefined ? st.customPaidAmount : null
        ]
      );
    }

    // 9. Migrate Payments
    console.log(`Migrating ${dbData.payments.length} payments...`);
    for (const p of dbData.payments) {
      await client.query(
        `INSERT INTO payments (
           receipt_no, student_id, student_name, grade, date, term,
           fee_categories, amount, payment_method, transaction_id, remarks,
           received_by, boarding_area, transport_payment_mode, transport_month,
           transport_fee, transport_opted
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
        [
          p.receiptNo, p.studentId, p.studentName, p.grade, p.date, p.term,
          JSON.stringify(p.feeCategories || []), Number(p.amount || 0),
          p.paymentMethod, p.transactionId, p.remarks, p.receivedBy,
          p.boardingArea, p.transportPaymentMode, p.transportMonth,
          Number(p.transportFee || 0), Boolean(p.transportOpted)
        ]
      );
    }

    // 10. Migrate WhatsApp logs
    for (const w of (dbData.whatsappLogs || [])) {
      await client.query(
        `INSERT INTO whatsapp_logs (student_id, student_name, parent_name, contact, amount_due, mode, sent_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [w.studentId, w.studentName, w.parentName, w.contact, w.amountDue || 0, w.mode, w.timestamp || new Date()]
      );
    }

    await client.query('COMMIT');
    console.log('Migration committed successfully to Neon PostgreSQL!');

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Migration failed and rolled back:', err);
    process.exit(1);
  } finally {
    await client.end();
  }
}

migrate();
