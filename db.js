const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;
const isPostgresEnabled = Boolean(connectionString && connectionString.trim().length > 0);

let pool = null;
if (isPostgresEnabled) {
  pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000
  });

  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err.message);
  });
}

function formatDateYMD(val) {
  if (!val) return '';
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(val);
  return str.includes('T') ? str.split('T')[0] : str.slice(0, 10);
}

function mapStudentRow(r) {
  const obj = {
    id: r.id,
    rollNo: r.roll_no || r.id,
    cardNo: r.card_no || '',
    name: r.name,
    grade: r.grade,
    section: r.section || 'A',
    parentName: r.parent_name || '',
    fatherName: r.father_name || '',
    dob: r.dob || '',
    contact: r.contact || '',
    email: r.email || '',
    address: r.address || '',
    boardingArea: r.boarding_area || 'None (Self Commute)',
    transportOpted: Boolean(r.transport_opted),
    transportType: r.transport_type || 'None',
    transportMonthlyFee: Number(r.transport_monthly_fee || 0),
    transportFee: Number(r.transport_fee || 0),
    concession: Number(r.concession || 0),
    academicYear: r.academic_year || '2026-2027'
  };
  if (r.custom_school_fee !== null && r.custom_school_fee !== undefined) {
    obj.customSchoolFee = Number(r.custom_school_fee);
  }
  if (r.custom_paid_amount !== null && r.custom_paid_amount !== undefined) {
    obj.customPaidAmount = Number(r.custom_paid_amount);
  }
  return obj;
}

function mapPaymentRow(r) {
  return {
    id: String(r.id),
    receiptNo: r.receipt_no,
    studentId: r.student_id,
    studentName: r.student_name || '',
    grade: r.grade || '',
    date: formatDateYMD(r.date),
    term: r.term || '',
    feeCategories: Array.isArray(r.fee_categories) ? r.fee_categories : [],
    amount: Number(r.amount || 0),
    paymentMethod: r.payment_method || 'Cash',
    transactionId: r.transaction_id || '',
    remarks: r.remarks || '',
    receivedBy: r.received_by || '',
    boardingArea: r.boarding_area || '',
    transportPaymentMode: r.transport_payment_mode || 'None',
    transportMonth: r.transport_month || '',
    transportFee: Number(r.transport_fee || 0),
    transportOpted: Boolean(r.transport_opted)
  };
}

function requirePool() {
  if (!pool) {
    throw new Error('DATABASE_URL is not configured. PostgreSQL connection unavailable.');
  }
  return pool;
}

async function testConnection() {
  const p = requirePool();
  await p.query('SELECT 1');
  return true;
}

async function loadFullDatabase() {
  const p = requirePool();
  const [
    schoolRes,
    colRes,
    structRes,
    areaRes,
    headingRes,
    studRes,
    payRes,
    waRes
  ] = await Promise.all([
    p.query('SELECT * FROM school_info ORDER BY id ASC LIMIT 1'),
    p.query('SELECT key, name FROM fee_columns ORDER BY key ASC'),
    p.query('SELECT * FROM fee_structures'),
    p.query('SELECT * FROM transport_areas ORDER BY id ASC'),
    p.query('SELECT headings FROM table_headings ORDER BY id DESC LIMIT 1'),
    p.query('SELECT * FROM students ORDER BY id ASC'),
    p.query('SELECT * FROM payments ORDER BY id ASC'),
    p.query('SELECT * FROM whatsapp_logs ORDER BY sent_at DESC LIMIT 200')
  ]);

  const gradeOrder = ["LKG", "UKG", "1st Std", "2nd Std", "3rd Std", "4th Std", "5th Std", "6th Std", "7th Std", "8th Std"];
  const feeStructures = structRes.rows.map(r => ({
    grade: r.grade,
    tuitionFee: Number(r.tuition_fee || 0),
    termFee: Number(r.term_fee || 0),
    examFee: Number(r.exam_fee || 0),
    labFee: Number(r.lab_fee || 0),
    libraryFee: Number(r.library_fee || 0),
    sportsFee: Number(r.sports_fee || 0),
    totalFee: Number(r.total_fee || 0)
  })).sort((a, b) => {
    const ia = gradeOrder.indexOf(a.grade);
    const ib = gradeOrder.indexOf(b.grade);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const sRow = schoolRes.rows[0];
  const schoolInfo = sRow ? {
    name: sRow.name,
    tagline: sRow.tagline,
    affiliation: sRow.affiliation,
    address: sRow.address,
    phone: sRow.phone,
    email: sRow.email,
    academicYear: sRow.academic_year
  } : {
    name: "Senthilvel Vidyalaya School",
    tagline: "Excellence in Education (LKG to 8th Std)",
    affiliation: "State Board & Matriculation Curriculum",
    address: "Pakkudi, Pudukottai",
    phone: "9789277169, 9445987169",
    email: "senthilvelvidyalaya@gmail.com",
    academicYear: "2026-2027"
  };

  return {
    feeColumns: colRes.rows.map(r => ({ key: r.key, name: r.name })),
    feeStructures,
    students: studRes.rows.map(mapStudentRow),
    payments: payRes.rows.map(mapPaymentRow),
    schoolInfo,
    transportAreas: areaRes.rows.map(r => ({
      id: r.id,
      placeName: r.place_name,
      monthlyFee: Number(r.monthly_fee || 0),
      yearlyFee: Number(r.yearly_fee || 0)
    })),
    whatsappLogs: waRes.rows.map(r => ({
      id: `wa-${r.id}`,
      timestamp: r.sent_at ? new Date(r.sent_at).toISOString() : new Date().toISOString(),
      studentId: r.student_id,
      studentName: r.student_name,
      parentName: r.parent_name,
      contact: r.contact,
      amountDue: Number(r.amount_due || 0),
      mode: r.mode,
      status: 'Sent'
    })),
    tableHeadings: (headingRes.rows[0] && headingRes.rows[0].headings) ? headingRes.rows[0].headings : {},
    lastUpdated: new Date().toISOString()
  };
}

async function saveFeeStructures(columns, structures) {
  const p = requirePool();
  const client = await p.connect();
  try {
    await client.query('BEGIN');
    if (Array.isArray(columns)) {
      await client.query('DELETE FROM fee_columns');
      for (const c of columns) {
        await client.query('INSERT INTO fee_columns (key, name) VALUES ($1, $2)', [c.key, c.name]);
      }
    }
    for (const f of structures) {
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
        [f.grade, Number(f.tuitionFee || 0), Number(f.termFee || 0), Number(f.examFee || 0), Number(f.labFee || 0), Number(f.libraryFee || 0), Number(f.sportsFee || 0), Number(f.totalFee || 0)]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function replaceTransportAreas(areas) {
  const p = requirePool();
  const client = await p.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM transport_areas');
    for (const a of areas) {
      await client.query(
        'INSERT INTO transport_areas (id, place_name, monthly_fee, yearly_fee) VALUES ($1, $2, $3, $4)',
        [a.id, a.placeName, Number(a.monthlyFee || 0), Number(a.yearlyFee || 0)]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function addTransportArea(area) {
  const p = requirePool();
  await p.query(
    'INSERT INTO transport_areas (id, place_name, monthly_fee, yearly_fee) VALUES ($1, $2, $3, $4)',
    [area.id, area.placeName, Number(area.monthlyFee || 0), Number(area.yearlyFee || 0)]
  );
  return area;
}

async function deleteTransportArea(id) {
  const p = requirePool();
  await p.query('DELETE FROM transport_areas WHERE id = $1', [id]);
}

async function insertStudent(st) {
  const p = requirePool();
  await p.query(
    `INSERT INTO students (
       id, roll_no, card_no, name, grade, section, parent_name, father_name, dob, contact,
       email, address, boarding_area, transport_opted, transport_type,
       transport_monthly_fee, transport_fee, concession, academic_year,
       custom_school_fee, custom_paid_amount
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
    [
      st.id, st.rollNo || st.id, st.cardNo || '', st.name, st.grade, st.section || 'A',
      st.parentName || '', st.fatherName || '', st.dob || '', st.contact || '',
      st.email || '', st.address || '', st.boardingArea || 'None (Self Commute)',
      Boolean(st.transportOpted), st.transportType || 'None',
      Number(st.transportMonthlyFee || 0), Number(st.transportFee || 0), Number(st.concession || 0),
      st.academicYear || '2026-2027',
      st.customSchoolFee !== undefined && st.customSchoolFee !== null ? Number(st.customSchoolFee) : null,
      st.customPaidAmount !== undefined && st.customPaidAmount !== null ? Number(st.customPaidAmount) : null
    ]
  );
  return st;
}

async function updateStudent(id, st) {
  const p = requirePool();
  const res = await p.query(
    `UPDATE students SET
       roll_no = $2, card_no = $3, name = $4, grade = $5, section = $6,
       parent_name = $7, father_name = $8, dob = $9, contact = $10,
       email = $11, address = $12, boarding_area = $13, transport_opted = $14,
       transport_type = $15, transport_monthly_fee = $16, transport_fee = $17,
       concession = $18, academic_year = $19, custom_school_fee = $20, custom_paid_amount = $21
     WHERE id = $1
     RETURNING *`,
    [
      id, st.rollNo || id, st.cardNo || '', st.name, st.grade, st.section || 'A',
      st.parentName || '', st.fatherName || '', st.dob || '', st.contact || '',
      st.email || '', st.address || '', st.boardingArea || 'None (Self Commute)',
      Boolean(st.transportOpted), st.transportType || 'None',
      Number(st.transportMonthlyFee || 0), Number(st.transportFee || 0), Number(st.concession || 0),
      st.academicYear || '2026-2027',
      st.customSchoolFee !== undefined && st.customSchoolFee !== null ? Number(st.customSchoolFee) : null,
      st.customPaidAmount !== undefined && st.customPaidAmount !== null ? Number(st.customPaidAmount) : null
    ]
  );
  return res.rows[0] ? mapStudentRow(res.rows[0]) : null;
}

async function deleteStudent(id) {
  const p = requirePool();
  const res = await p.query('DELETE FROM students WHERE id = $1 RETURNING id', [id]);
  return res.rowCount > 0;
}

async function insertPaymentTransactional(input) {
  const p = requirePool();
  const client = await p.connect();
  try {
    await client.query('BEGIN');

    // Lock payments count safely inside transaction to prevent duplicate receipt numbers
    const countRes = await client.query('SELECT COUNT(*)::int AS cnt FROM payments');
    const receiptCount = countRes.rows[0].cnt + 1001;
    const receiptNo = `REC-2026-${receiptCount}`;

    const today = new Date().toISOString().split('T')[0];
    const txnId = input.transactionId || `TXN-${Date.now().toString().slice(-6)}`;

    const insRes = await client.query(
      `INSERT INTO payments (
         receipt_no, student_id, student_name, grade, date, term,
         fee_categories, amount, payment_method, transaction_id, remarks,
         received_by, boarding_area, transport_payment_mode, transport_month,
         transport_fee, transport_opted
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       RETURNING *`,
      [
        receiptNo,
        input.studentId,
        input.studentName,
        input.grade,
        today,
        input.term || 'Term 1',
        JSON.stringify(input.feeCategories || ['Tuition Fee']),
        Number(input.amount),
        input.paymentMethod || 'Cash',
        txnId,
        input.remarks || '',
        input.receivedBy || 'Accounts Desk',
        input.boardingArea || 'Campus / Local',
        input.transportPaymentMode || 'None',
        input.transportMonth || '',
        Number(input.transportFee || 0),
        Boolean(input.transportOpted)
      ]
    );

    await client.query('COMMIT');
    return mapPaymentRow(insRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function updatePayment(key, body) {
  const p = requirePool();
  const findRes = await p.query(
    'SELECT * FROM payments WHERE id::text = $1 OR receipt_no = $1 LIMIT 1',
    [String(key)]
  );
  if (findRes.rows.length === 0) return null;

  const existing = mapPaymentRow(findRes.rows[0]);
  const newAmount = body.amount !== undefined ? Number(body.amount) : Number(existing.amount);
  const newTransportFee = body.transportFee !== undefined
    ? Number(body.transportFee)
    : (existing.transportFee ? newAmount : existing.transportFee);

  const updRes = await p.query(
    `UPDATE payments SET
       amount = $2,
       term = $3,
       payment_method = $4,
       remarks = $5,
       transport_month = $6,
       transport_fee = $7,
       fee_categories = $8
     WHERE id = $1
     RETURNING *`,
    [
      findRes.rows[0].id,
      newAmount,
      body.term !== undefined ? body.term : existing.term,
      body.paymentMethod !== undefined ? body.paymentMethod : existing.paymentMethod,
      body.remarks !== undefined ? body.remarks : existing.remarks,
      body.transportMonth !== undefined ? body.transportMonth : existing.transportMonth,
      newTransportFee,
      JSON.stringify(body.feeCategories !== undefined ? body.feeCategories : existing.feeCategories)
    ]
  );
  return mapPaymentRow(updRes.rows[0]);
}

async function deletePayment(key) {
  const p = requirePool();
  const res = await p.query(
    'DELETE FROM payments WHERE id::text = $1 OR receipt_no = $1 RETURNING id',
    [String(key)]
  );
  return res.rowCount > 0;
}

async function insertWhatsappLog(logEntry) {
  const p = requirePool();
  const res = await p.query(
    `INSERT INTO whatsapp_logs (student_id, student_name, parent_name, contact, amount_due, mode, sent_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [
      logEntry.studentId,
      logEntry.studentName,
      logEntry.parentName,
      logEntry.contact,
      Number(logEntry.amountDue || 0),
      logEntry.mode || 'Due Reminder',
      logEntry.timestamp || new Date()
    ]
  );
  const r = res.rows[0];
  return {
    id: `wa-${r.id}`,
    timestamp: new Date(r.sent_at).toISOString(),
    studentId: r.student_id,
    studentName: r.student_name,
    parentName: r.parent_name,
    contact: r.contact,
    amountDue: Number(r.amount_due || 0),
    mode: r.mode,
    status: 'Sent'
  };
}

async function upsertTableHeading(key, text) {
  const p = requirePool();
  const client = await p.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query('SELECT id, headings FROM table_headings ORDER BY id DESC LIMIT 1');
    const headings = (res.rows[0] && res.rows[0].headings) ? { ...res.rows[0].headings } : {};
    if (text === null || text === undefined || String(text).trim() === '') {
      delete headings[key];
    } else {
      headings[key] = String(text).trim();
    }
    if (res.rows[0]) {
      await client.query('UPDATE table_headings SET headings = $1 WHERE id = $2', [JSON.stringify(headings), res.rows[0].id]);
    } else {
      await client.query('INSERT INTO table_headings (headings) VALUES ($1)', [JSON.stringify(headings)]);
    }
    await client.query('COMMIT');
    return headings;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function restoreDatabaseTransactional(dbData) {
  const p = requirePool();
  const client = await p.connect();
  try {
    await client.query('BEGIN');
    await client.query('TRUNCATE payments, students, fee_structures, transport_areas, fee_columns, school_info, table_headings RESTART IDENTITY CASCADE');

    if (dbData.schoolInfo) {
      const s = dbData.schoolInfo;
      await client.query(
        'INSERT INTO school_info (name, tagline, affiliation, address, phone, email, academic_year) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [s.name, s.tagline || '', s.affiliation || '', s.address || '', s.phone || '', s.email || '', s.academicYear || '2026-2027']
      );
    }

    for (const f of (dbData.feeStructures || [])) {
      await client.query(
        `INSERT INTO fee_structures (grade, tuition_fee, term_fee, exam_fee, lab_fee, library_fee, sports_fee, total_fee)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [f.grade, f.tuitionFee || 0, f.termFee || 0, f.examFee || 0, f.labFee || 0, f.libraryFee || 0, f.sportsFee || 0, f.totalFee || 0]
      );
    }

    for (const a of (dbData.transportAreas || [])) {
      await client.query(
        'INSERT INTO transport_areas (id, place_name, monthly_fee, yearly_fee) VALUES ($1,$2,$3,$4)',
        [a.id, a.placeName, a.monthlyFee || 0, a.yearlyFee || 0]
      );
    }

    for (const c of (dbData.feeColumns || [])) {
      await client.query('INSERT INTO fee_columns (key, name) VALUES ($1,$2)', [c.key, c.name]);
    }

    await client.query('INSERT INTO table_headings (headings) VALUES ($1)', [JSON.stringify(dbData.tableHeadings || {})]);

    for (const st of dbData.students) {
      await client.query(
        `INSERT INTO students (
           id, roll_no, card_no, name, grade, section, parent_name, father_name, dob, contact,
           email, address, boarding_area, transport_opted, transport_type,
           transport_monthly_fee, transport_fee, concession, academic_year,
           custom_school_fee, custom_paid_amount
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
        [
          st.id, st.rollNo || st.id, st.cardNo || '', st.name, st.grade, st.section || 'A',
          st.parentName || '', st.fatherName || '', st.dob || '', st.contact || '',
          st.email || '', st.address || '', st.boardingArea || 'None (Self Commute)',
          Boolean(st.transportOpted), st.transportType || 'None',
          Number(st.transportMonthlyFee || 0), Number(st.transportFee || 0), Number(st.concession || 0),
          st.academicYear || '2026-2027',
          st.customSchoolFee !== undefined && st.customSchoolFee !== null ? Number(st.customSchoolFee) : null,
          st.customPaidAmount !== undefined && st.customPaidAmount !== null ? Number(st.customPaidAmount) : null
        ]
      );
    }

    for (const pm of (dbData.payments || [])) {
      await client.query(
        `INSERT INTO payments (
           receipt_no, student_id, student_name, grade, date, term,
           fee_categories, amount, payment_method, transaction_id, remarks,
           received_by, boarding_area, transport_payment_mode, transport_month,
           transport_fee, transport_opted
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [
          pm.receiptNo, pm.studentId, pm.studentName || '', pm.grade || '', pm.date, pm.term || '',
          JSON.stringify(pm.feeCategories || []), Number(pm.amount || 0),
          pm.paymentMethod || 'Cash', pm.transactionId || '', pm.remarks || '',
          pm.receivedBy || '', pm.boardingArea || '', pm.transportPaymentMode || 'None',
          pm.transportMonth || '', Number(pm.transportFee || 0), Boolean(pm.transportOpted)
        ]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  isPostgresEnabled,
  testConnection,
  loadFullDatabase,
  saveFeeStructures,
  replaceTransportAreas,
  addTransportArea,
  deleteTransportArea,
  insertStudent,
  updateStudent,
  deleteStudent,
  insertPaymentTransactional,
  updatePayment,
  deletePayment,
  insertWhatsappLog,
  upsertTableHeading,
  restoreDatabaseTransactional
};
