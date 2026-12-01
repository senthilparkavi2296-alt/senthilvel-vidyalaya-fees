const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const pgDb = require('./db');
const auth = require('./auth');

const app = express();
const PORT = process.env.PORT || 5000;
const DB_FILE = path.join(__dirname, 'database.json');

// Restricted CORS: allow production domain, configured ALLOWED_ORIGIN, and localhost for staging
const allowedOrigins = [
  'https://senthilvel-vidyalaya-fees.onrender.com',
  process.env.ALLOWED_ORIGIN
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true); // same-origin or server-to-server
    if (allowedOrigins.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }
    return callback(new Error('CORS policy: Origin not allowed'));
  },
  credentials: true
}));

app.use(express.json({ limit: '50mb' }));
app.use(auth.requireAdminAuth);
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html') || filePath.endsWith('.js') || filePath.endsWith('.css')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
  }
}));

// Default seed data for Senthilvel Vidyalaya School
const defaultFeeColumns = [
  { key: "tuitionFee", name: "Tuition" },
  { key: "termFee", name: "Term" },
  { key: "examFee", name: "Exam" },
  { key: "labFee", name: "Lab" },
  { key: "libraryFee", name: "Library" },
  { key: "sportsFee", name: "Sports" }
];

const defaultTransportAreas = [
  { id: "area-1", placeName: "Pakkudi (Local / Village)", monthlyFee: 500, yearlyFee: 5000 },
  { id: "area-2", placeName: "Alangudi", monthlyFee: 600, yearlyFee: 6000 },
  { id: "area-3", placeName: "Keeramangalam", monthlyFee: 700, yearlyFee: 7000 },
  { id: "area-4", placeName: "Pudukkottai Town", monthlyFee: 800, yearlyFee: 8000 },
  { id: "area-5", placeName: "Vadakadu", monthlyFee: 650, yearlyFee: 6500 },
  { id: "area-6", placeName: "Perungalur", monthlyFee: 750, yearlyFee: 7500 }
];

const initialFeeStructures = [
  { grade: "LKG", tuitionFee: 14000, termFee: 3000, examFee: 1500, labFee: 500, libraryFee: 500, sportsFee: 1000, totalFee: 20000 },
  { grade: "UKG", tuitionFee: 15000, termFee: 3000, examFee: 1500, labFee: 500, libraryFee: 500, sportsFee: 1000, totalFee: 21500 },
  { grade: "1st Std", tuitionFee: 17000, termFee: 3500, examFee: 1800, labFee: 1000, libraryFee: 700, sportsFee: 1000, totalFee: 25000 },
  { grade: "2nd Std", tuitionFee: 18000, termFee: 3500, examFee: 1800, labFee: 1000, libraryFee: 700, sportsFee: 1000, totalFee: 26000 },
  { grade: "3rd Std", tuitionFee: 19000, termFee: 4000, examFee: 2000, labFee: 1200, libraryFee: 800, sportsFee: 1000, totalFee: 28000 },
  { grade: "4th Std", tuitionFee: 20000, termFee: 4000, examFee: 2000, labFee: 1500, libraryFee: 1000, sportsFee: 1500, totalFee: 30000 },
  { grade: "5th Std", tuitionFee: 21000, termFee: 4500, examFee: 2200, labFee: 1800, libraryFee: 1000, sportsFee: 1500, totalFee: 32000 },
  { grade: "6th Std", tuitionFee: 23000, termFee: 5000, examFee: 2500, labFee: 2000, libraryFee: 1200, sportsFee: 1800, totalFee: 35500 },
  { grade: "7th Std", tuitionFee: 24500, termFee: 5000, examFee: 2500, labFee: 2500, libraryFee: 1200, sportsFee: 1800, totalFee: 37500 },
  { grade: "8th Std", tuitionFee: 26000, termFee: 5500, examFee: 2800, labFee: 3000, libraryFee: 1200, sportsFee: 2000, totalFee: 40500 }
];

let initialStudents = [];
try {
  const seedFile = path.join(__dirname, 'seed_students.json');
  if (fs.existsSync(seedFile)) {
    initialStudents = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
  }
} catch (e) {
  console.error("Error loading seed_students.json:", e);
}

const initialPayments = [];

// Helper to initialize or load DB
function loadDatabase() {
  if (!fs.existsSync(DB_FILE)) {
    const data = {
      feeColumns: defaultFeeColumns,
      feeStructures: initialFeeStructures,
      students: initialStudents,
      payments: initialPayments,
      transportAreas: defaultTransportAreas,
      schoolInfo: {
        name: "Senthilvel Vidyalaya School",
        tagline: "Excellence in Education (LKG to 8th Std)",
        affiliation: "State Board & Matriculation Curriculum",
        address: "Pakkudi, Pudukottai",
        phone: "9789277169, 9445987169",
        email: "senthilvelvidyalaya@gmail.com",
        academicYear: "2026-2027"
      }
    };
    saveDatabase(data);
    return data;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed.feeColumns || !Array.isArray(parsed.feeColumns)) {
      parsed.feeColumns = defaultFeeColumns;
    }
    if (!parsed.transportAreas || !Array.isArray(parsed.transportAreas)) {
      parsed.transportAreas = defaultTransportAreas;
    }
    if (!parsed.tableHeadings || typeof parsed.tableHeadings !== 'object') {
      parsed.tableHeadings = {};
    }
    return parsed;
  } catch (e) {
    console.error("Error reading database:", e);
    return { feeColumns: defaultFeeColumns, feeStructures: initialFeeStructures, students: initialStudents, payments: initialPayments, transportAreas: defaultTransportAreas, tableHeadings: {} };
  }
}

function saveDatabase(data) {
  data.lastUpdated = new Date().toISOString();
  const tmpFile = DB_FILE + '.tmp';
  const jsonStr = JSON.stringify(data, null, 2);
  try {
    fs.writeFileSync(tmpFile, jsonStr, 'utf8');
    // Verify tmp write before moving
    JSON.parse(fs.readFileSync(tmpFile, 'utf8'));
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.error("Atomic save fallback:", err);
    fs.writeFileSync(DB_FILE, jsonStr, 'utf8');
  }
}

async function getDbState() {
  if (pgDb.isPostgresEnabled) {
    return await pgDb.loadFullDatabase();
  }
  return loadDatabase();
}

// -------------------------------------------------------------
// Automatic Data Protection & Snapshot Engine
// -------------------------------------------------------------
const BACKUPS_DIR = path.join(__dirname, 'backups');
if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });

async function createAutomaticBackup(reason = 'auto') {
  try {
    let parsed = null;
    if (pgDb.isPostgresEnabled) {
      parsed = await pgDb.loadFullDatabase();
    } else {
      if (!fs.existsSync(DB_FILE)) return null;
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      parsed = JSON.parse(raw);
    }
    if (!parsed || !parsed.students || !Array.isArray(parsed.students) || parsed.students.length === 0) {
      return null; // Never backup an empty or invalid database
    }
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `backup_${reason}_${ts}.json`;
    const filepath = path.join(BACKUPS_DIR, filename);
    fs.writeFileSync(filepath, JSON.stringify(parsed, null, 2), 'utf8');

    // Maintain rotating history (keep up to 35, never delete gold or production backups)
    const files = fs.readdirSync(BACKUPS_DIR).filter(f => f.endsWith('.json')).sort();
    if (files.length > 35) {
      const candidates = files.filter(f => !f.includes('gold') && !f.includes('production_backup') && !f.includes('production_snapshot'));
      if (candidates.length > 25) {
        const toDelete = candidates.slice(0, candidates.length - 25);
        toDelete.forEach(f => {
          try { fs.unlinkSync(path.join(BACKUPS_DIR, f)); } catch(e){}
        });
      }
    }
    return {
      filename,
      filepath,
      timestamp: new Date().toISOString(),
      studentCount: parsed.students.length,
      paymentCount: (parsed.payments || []).length
    };
  } catch (err) {
    console.error("Automatic backup error:", err.message);
    return null;
  }
}

// Startup automatic backup snapshot
setTimeout(() => { createAutomaticBackup('startup'); }, 2000);

// Periodic automatic backup every 6 hours
setInterval(() => {
  createAutomaticBackup('scheduled');
}, 6 * 60 * 60 * 1000);

// Compute student fee summary
function getStudentFeeSummary(student, db) {
  const structure = db.feeStructures.find(f => f.grade === student.grade) || {
    tuitionFee: 0, termFee: 0, examFee: 0, labFee: 0, libraryFee: 0, sportsFee: 0, totalFee: 0
  };
  
  // Allow per-student custom school fee override; fall back to class fee structure
  const baseTotal = student.customSchoolFee !== undefined && student.customSchoolFee !== null && student.customSchoolFee !== ''
    ? Number(student.customSchoolFee)
    : (structure.totalFee || 0);
  const classBaseTotal = structure.totalFee || 0; // always expose original class fee
  const transportFee = Number(student.transportFee || 0);
  const concession = Number(student.concession || 0);
  const netSchoolPayable = Math.max(0, baseTotal - concession);
  const grossPayable = baseTotal + transportFee;
  const netPayable = Math.max(0, grossPayable - concession);

  const studentPayments = db.payments.filter(p => p.studentId === student.id);
  const paymentSum = studentPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

  // Allow direct custom/override Paid amount if set
  const hasCustomPaid = student.customPaidAmount !== undefined && student.customPaidAmount !== null && student.customPaidAmount !== '';
  const totalPaid = hasCustomPaid ? Number(student.customPaidAmount) : paymentSum;
  const balanceDue = Math.max(0, netPayable - totalPaid);

  // Compute school paid vs van paid separately:
  let vanPaid = 0;
  studentPayments.forEach(p => {
    if (p.transportFee && Number(p.transportFee) > 0) {
      vanPaid += Math.min(Number(p.transportFee), Number(p.amount || 0));
    } else if (p.feeCategories && p.feeCategories.some(c => c.toLowerCase().includes('transport'))) {
      vanPaid += Math.min(transportFee, Number(p.amount || 0));
    }
  });
  vanPaid = Math.min(transportFee, vanPaid);
  const schoolPaid = Math.min(netSchoolPayable, Math.max(0, totalPaid - vanPaid));
  
  // Pending amounts separately:
  const schoolDue = Math.max(0, netSchoolPayable - schoolPaid);
  const vanDue = Math.max(0, transportFee - vanPaid);

  let status = "Unpaid";
  if (totalPaid >= netPayable && netPayable > 0) {
    status = "Paid";
  } else if (totalPaid > 0) {
    status = "Partial";
  }

  return {
    ...student,
    feeStructure: structure,
    baseTotal,
    classBaseTotal,
    hasCustomFee: (student.customSchoolFee !== undefined && student.customSchoolFee !== null && student.customSchoolFee !== ''),
    hasCustomPaid,
    paymentSum,
    grossPayable,
    netPayable,
    netSchoolPayable,
    schoolPaid,
    schoolDue,
    vanPaid,
    vanDue,
    totalPaid,
    balanceDue,
    status,
    payments: studentPayments
  };
}

// Health check endpoint (public)
app.get('/api/health', async (req, res) => {
  try {
    if (pgDb.isPostgresEnabled) {
      await pgDb.testConnection();
      return res.json({ status: 'ok', database: 'neon-postgresql' });
    }
    return res.json({ status: 'ok', database: 'local-json' });
  } catch (err) {
    return res.status(503).json({ status: 'error', database: 'neon-postgresql', error: err.message });
  }
});

// Authentication Endpoints
app.get('/api/auth/status', (req, res) => {
  const cookies = auth.parseCookies(req);
  const session = auth.verifyToken(cookies[auth.SESSION_COOKIE_NAME]);
  res.json({
    authenticated: Boolean(session),
    user: session ? session.user : null,
    adminConfigured: auth.isAdminConfigured()
  });
});

app.post('/api/auth/login', (req, res) => {
  const ip = auth.getClientIp(req);
  const limit = auth.checkLoginRateLimit(ip);
  if (!limit.allowed) {
    return res.status(429).json({
      error: `Too many failed login attempts. Try again in ${limit.retryAfterSec} seconds.`
    });
  }

  if (!auth.isAdminConfigured()) {
    return res.status(503).json({
      error: 'Admin credentials not configured on server (set ADMIN_PASSWORD_HASH or ADMIN_PASSWORD).'
    });
  }

  const { username, password } = req.body || {};
  if (!auth.verifyAdminCredentials(username, password)) {
    auth.recordFailedLogin(ip);
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  auth.clearLoginAttempts(ip);
  auth.setSessionCookie(res, String(username || 'admin').trim());
  res.json({ success: true, user: String(username || 'admin').trim() });
});

app.post('/api/auth/logout', (req, res) => {
  auth.clearSessionCookie(res);
  res.json({ success: true });
});

// Routes
// 1. School Info & Stats
app.get('/api/stats', async (req, res) => {
  try {
    const db = await getDbState();
    const studentsWithSummary = db.students.map(s => getStudentFeeSummary(s, db));
    
    const totalStudents = studentsWithSummary.length;
    const totalExpected = studentsWithSummary.reduce((acc, s) => acc + s.netPayable, 0);
    const totalCollected = studentsWithSummary.reduce((acc, s) => acc + s.totalPaid, 0);
    const totalOutstanding = studentsWithSummary.reduce((acc, s) => acc + s.balanceDue, 0);
    
    const paidCount = studentsWithSummary.filter(s => s.status === 'Paid').length;
    const partialCount = studentsWithSummary.filter(s => s.status === 'Partial').length;
    const unpaidCount = studentsWithSummary.filter(s => s.status === 'Unpaid').length;

    // Grade-wise breakdown
    const grades = ["LKG", "UKG", "1st Std", "2nd Std", "3rd Std", "4th Std", "5th Std", "6th Std", "7th Std", "8th Std"];
    const gradeBreakdown = grades.map(g => {
      const list = studentsWithSummary.filter(s => s.grade === g);
      const expected = list.reduce((a, b) => a + b.netPayable, 0);
      const collected = list.reduce((a, b) => a + b.totalPaid, 0);
      const due = list.reduce((a, b) => a + b.balanceDue, 0);
      return {
        grade: g,
        studentsCount: list.length,
        expected,
        collected,
        due
      };
    });

    res.json({
      schoolInfo: db.schoolInfo,
      feeColumns: db.feeColumns || defaultFeeColumns,
      transportAreas: db.transportAreas || defaultTransportAreas,
      summary: {
        totalStudents,
        totalExpected,
        totalCollected,
        totalOutstanding,
        paidCount,
        partialCount,
        unpaidCount
      },
      gradeBreakdown
    });
  } catch (err) {
    console.error('Stats error:', err);
    res.status(503).json({ error: 'Database unavailable: ' + err.message });
  }
});

// 2. Fee Structures
app.get('/api/fees-structure', async (req, res) => {
  try {
    const db = await getDbState();
    const columns = db.feeColumns || defaultFeeColumns;
    res.json({
      columns,
      structures: db.feeStructures
    });
  } catch (err) {
    res.status(503).json({ error: 'Database unavailable: ' + err.message });
  }
});

app.put('/api/fees-structure', async (req, res) => {
  try {
    const db = await getDbState();
    const body = req.body;
    let updatedColumns = db.feeColumns || defaultFeeColumns;

    if (body.columns && Array.isArray(body.columns)) {
      updatedColumns = body.columns.map(c => ({
        key: c.key || `col_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        name: (c.name || 'Fee Head').trim()
      }));
      db.feeColumns = updatedColumns;
    }

    const structuresInput = Array.isArray(body) ? body : (body.structures || []);
    if (Array.isArray(structuresInput)) {
      db.feeStructures = structuresInput.map(item => {
        const row = { ...item };
        let total = 0;
        updatedColumns.forEach(col => {
          total += Number(row[col.key] || 0);
        });
        row.totalFee = total;
        return row;
      });
      if (pgDb.isPostgresEnabled) {
        await pgDb.saveFeeStructures(db.feeColumns, db.feeStructures);
      } else {
        saveDatabase(db);
      }
      return res.json({ success: true, columns: db.feeColumns, feeStructures: db.feeStructures });
    }
    res.status(400).json({ error: "Invalid data format" });
  } catch (err) {
    res.status(503).json({ error: 'Database write failed: ' + err.message });
  }
});

// 2.5 Place-Wise Transportation Fee Structure
app.get('/api/transport-areas', async (req, res) => {
  try {
    const db = await getDbState();
    res.json(db.transportAreas || defaultTransportAreas);
  } catch (err) {
    res.status(503).json({ error: 'Database unavailable: ' + err.message });
  }
});

app.put('/api/transport-areas', async (req, res) => {
  try {
    const body = req.body;
    const list = Array.isArray(body) ? body : (body.areas || []);
    if (Array.isArray(list)) {
      const normalized = list.map((item, idx) => ({
        id: item.id || `area-${idx + 1}-${Date.now()}`,
        placeName: (item.placeName || 'Area').trim(),
        monthlyFee: Number(item.monthlyFee || 0),
        yearlyFee: Number(item.yearlyFee || 0)
      }));
      if (pgDb.isPostgresEnabled) {
        await pgDb.replaceTransportAreas(normalized);
      } else {
        const db = loadDatabase();
        db.transportAreas = normalized;
        saveDatabase(db);
      }
      return res.json({ success: true, transportAreas: normalized });
    }
    res.status(400).json({ error: "Invalid data format" });
  } catch (err) {
    res.status(503).json({ error: 'Database write failed: ' + err.message });
  }
});

app.post('/api/transport-areas', async (req, res) => {
  try {
    const { placeName, monthlyFee, yearlyFee } = req.body;
    if (!placeName || !placeName.trim()) {
      return res.status(400).json({ error: "Place Name is required" });
    }

    const newArea = {
      id: `area-${Date.now()}`,
      placeName: placeName.trim(),
      monthlyFee: Number(monthlyFee || 0),
      yearlyFee: Number(yearlyFee || 0)
    };

    if (pgDb.isPostgresEnabled) {
      await pgDb.addTransportArea(newArea);
    } else {
      const db = loadDatabase();
      db.transportAreas = db.transportAreas || defaultTransportAreas;
      db.transportAreas.push(newArea);
      saveDatabase(db);
    }
    res.status(201).json(newArea);
  } catch (err) {
    res.status(503).json({ error: 'Database write failed: ' + err.message });
  }
});

app.delete('/api/transport-areas/:id', async (req, res) => {
  try {
    if (pgDb.isPostgresEnabled) {
      await pgDb.deleteTransportArea(req.params.id);
    } else {
      const db = loadDatabase();
      db.transportAreas = (db.transportAreas || defaultTransportAreas).filter(a => a.id !== req.params.id);
      saveDatabase(db);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(503).json({ error: 'Database delete failed: ' + err.message });
  }
});

// 3. Students
app.get('/api/students', async (req, res) => {
  try {
    const db = await getDbState();
    const { grade, search, status } = req.query;
    let students = db.students.map(s => getStudentFeeSummary(s, db));

    if (grade && grade !== 'All') {
      students = students.filter(s => s.grade.toLowerCase() === grade.toLowerCase());
    }

    if (status && status !== 'All') {
      students = students.filter(s => s.status.toLowerCase() === status.toLowerCase());
    }

    if (search) {
      const q = search.toLowerCase();
      students = students.filter(s => 
        s.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        (s.rollNo && s.rollNo.toLowerCase().includes(q)) ||
        (s.contact && s.contact.includes(q)) ||
        (s.parentName && s.parentName.toLowerCase().includes(q)) ||
        (s.boardingArea && s.boardingArea.toLowerCase().includes(q))
      );
    }

    res.json(students);
  } catch (err) {
    res.status(503).json({ error: 'Database unavailable: ' + err.message });
  }
});

app.get('/api/students/:id', async (req, res) => {
  try {
    const db = await getDbState();
    const student = db.students.find(s => s.id === req.params.id);
    if (!student) {
      return res.status(404).json({ error: "Student not found" });
    }
    res.json(getStudentFeeSummary(student, db));
  } catch (err) {
    res.status(503).json({ error: 'Database unavailable: ' + err.message });
  }
});

app.post('/api/students', async (req, res) => {
  try {
    const db = await getDbState();
    const newStudent = req.body;

    if (!newStudent.name || !newStudent.grade) {
      return res.status(400).json({ error: "Name and Grade are required" });
    }

    const count = db.students.length + 1;
    const gradeCode = newStudent.grade.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const rollNo = newStudent.rollNo ? newStudent.rollNo.trim() : `${gradeCode}-${String(count).padStart(2, '0')}`;
    
    const tFee = Number(newStudent.transportFee || 0);
    const tOpted = Boolean(newStudent.transportOpted === true || newStudent.transportOpted === 'true' || tFee > 0);

    const studentData = {
      id: rollNo,
      rollNo: rollNo,
      name: newStudent.name.trim(),
      grade: newStudent.grade,
      section: newStudent.section || 'A',
      parentName: newStudent.parentName || '',
      contact: newStudent.contact || '',
      email: newStudent.email || '',
      address: newStudent.address || '',
      boardingArea: newStudent.boardingArea || (tOpted ? "Pakkudi (Local / Village)" : "None (Self Commute)"),
      transportOpted: tOpted,
      transportType: newStudent.transportType || (tOpted ? "Yearly" : "None"),
      transportMonthlyFee: Number(newStudent.transportMonthlyFee || (tFee > 0 ? Math.round(tFee / 10) : 0)),
      transportFee: tFee,
      concession: Number(newStudent.concession || 0),
      academicYear: newStudent.academicYear || "2026-2027"
    };

    if (pgDb.isPostgresEnabled) {
      await pgDb.insertStudent(studentData);
      const updatedDb = await pgDb.loadFullDatabase();
      return res.status(201).json(getStudentFeeSummary(studentData, updatedDb));
    } else {
      db.students.push(studentData);
      saveDatabase(db);
      return res.status(201).json(getStudentFeeSummary(studentData, db));
    }
  } catch (err) {
    res.status(503).json({ error: 'Database write failed: ' + err.message });
  }
});

app.put('/api/students/:id', async (req, res) => {
  try {
    const db = await getDbState();
    const index = db.students.findIndex(s => s.id === req.params.id);
    if (index === -1) {
      return res.status(404).json({ error: "Student not found" });
    }

    const existing = db.students[index];
    const tFee = req.body.transportFee !== undefined ? Number(req.body.transportFee) : Number(existing.transportFee || 0);
    let tOpted = req.body.transportOpted !== undefined 
      ? (req.body.transportOpted === true || req.body.transportOpted === 'true') 
      : Boolean(existing.transportOpted);
    if (tFee > 0) {
      tOpted = true;
    }

    const updated = {
      ...existing,
      ...req.body,
      boardingArea: req.body.boardingArea !== undefined ? req.body.boardingArea : existing.boardingArea,
      transportType: req.body.transportType !== undefined ? req.body.transportType : existing.transportType,
      transportMonthlyFee: req.body.transportMonthlyFee !== undefined ? Number(req.body.transportMonthlyFee) : existing.transportMonthlyFee,
      transportFee: tFee,
      transportOpted: tOpted,
      customSchoolFee: req.body.customSchoolFee !== undefined
        ? (req.body.customSchoolFee === '' || req.body.customSchoolFee === null ? null : Number(req.body.customSchoolFee))
        : existing.customSchoolFee,
      customPaidAmount: req.body.customPaidAmount !== undefined
        ? (req.body.customPaidAmount === '' || req.body.customPaidAmount === null ? null : Number(req.body.customPaidAmount))
        : existing.customPaidAmount,
      id: existing.id
    };

    if (pgDb.isPostgresEnabled) {
      const saved = await pgDb.updateStudent(existing.id, updated);
      const updatedDb = await pgDb.loadFullDatabase();
      return res.json(getStudentFeeSummary(saved, updatedDb));
    } else {
      db.students[index] = updated;
      saveDatabase(db);
      return res.json(getStudentFeeSummary(updated, db));
    }
  } catch (err) {
    res.status(503).json({ error: 'Database write failed: ' + err.message });
  }
});

app.delete('/api/students/:id', async (req, res) => {
  try {
    if (pgDb.isPostgresEnabled) {
      const deleted = await pgDb.deleteStudent(req.params.id);
      if (!deleted) return res.status(404).json({ error: "Student not found" });
      return res.json({ success: true, message: "Student and associated records deleted" });
    }
    const db = loadDatabase();
    const student = db.students.find(s => s.id === req.params.id);
    if (!student) {
      return res.status(404).json({ error: "Student not found" });
    }

    db.students = db.students.filter(s => s.id !== req.params.id);
    db.payments = db.payments.filter(p => p.studentId !== req.params.id);
    saveDatabase(db);
    res.json({ success: true, message: "Student and associated records deleted" });
  } catch (err) {
    res.status(503).json({ error: 'Database delete failed: ' + err.message });
  }
});

// 4. Payments
app.get('/api/payments', async (req, res) => {
  try {
    const db = await getDbState();
    const { studentId, grade, fromDate, toDate } = req.query;
    let payments = [...db.payments];

    if (studentId) {
      payments = payments.filter(p => p.studentId === studentId);
    }
    if (grade && grade !== 'All') {
      payments = payments.filter(p => p.grade === grade);
    }
    if (fromDate) {
      payments = payments.filter(p => p.date >= fromDate);
    }
    if (toDate) {
      payments = payments.filter(p => p.date <= toDate);
    }

    payments.sort((a, b) => new Date(b.date) - new Date(a.date));
    res.json(payments);
  } catch (err) {
    res.status(503).json({ error: 'Database unavailable: ' + err.message });
  }
});

app.post('/api/payments', async (req, res) => {
  try {
    const db = await getDbState();
    const { 
      studentId, 
      amount, 
      paymentMethod, 
      term, 
      feeCategories, 
      transactionId, 
      remarks, 
      receivedBy,
      boardingArea,
      transportPaymentMode,
      transportMonth,
      transportAmount
    } = req.body;

    const student = db.students.find(s => s.id === studentId);
    if (!student) {
      return res.status(404).json({ error: "Student not found" });
    }

    const parsedAmount = Number(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ error: "Valid payment amount is required" });
    }

    const resolvedTransportFee = (transportAmount !== undefined && transportAmount !== null && transportAmount !== "")
      ? Number(transportAmount)
      : Number(student.transportFee || 0);

    const resolvedBoardingArea = (boardingArea && boardingArea.trim()) 
      ? boardingArea.trim() 
      : (student.boardingArea || "Campus / Local");

    if (pgDb.isPostgresEnabled) {
      const paymentRecord = await pgDb.insertPaymentTransactional({
        studentId: student.id,
        studentName: student.name,
        grade: student.grade,
        term: term || "Term 1",
        feeCategories: Array.isArray(feeCategories) && feeCategories.length ? feeCategories : ["Tuition Fee"],
        amount: parsedAmount,
        paymentMethod: paymentMethod || "Cash",
        transactionId,
        remarks: remarks || "",
        receivedBy: receivedBy || "Accounts Desk",
        boardingArea: resolvedBoardingArea,
        transportPaymentMode: transportPaymentMode || (student.transportOpted ? "Yearly" : "None"),
        transportMonth: transportMonth || "",
        transportFee: resolvedTransportFee,
        transportOpted: Boolean(student.transportOpted || resolvedTransportFee > 0)
      });
      const updatedDb = await pgDb.loadFullDatabase();
      const updatedStudentSummary = getStudentFeeSummary(student, updatedDb);
      return res.status(201).json({
        payment: paymentRecord,
        studentSummary: updatedStudentSummary,
        schoolInfo: updatedDb.schoolInfo
      });
    }

    const receiptCount = db.payments.length + 1001;
    const receiptNo = `REC-2026-${receiptCount}`;

    const paymentRecord = {
      receiptNo,
      studentId: student.id,
      studentName: student.name,
      grade: student.grade,
      date: new Date().toISOString().split('T')[0],
      term: term || "Term 1",
      feeCategories: Array.isArray(feeCategories) && feeCategories.length ? feeCategories : ["Tuition Fee"],
      amount: parsedAmount,
      paymentMethod: paymentMethod || "Cash",
      transactionId: transactionId || `TXN-${Date.now().toString().slice(-6)}`,
      remarks: remarks || "",
      receivedBy: receivedBy || "Accounts Desk",
      boardingArea: resolvedBoardingArea,
      transportPaymentMode: transportPaymentMode || (student.transportOpted ? "Yearly" : "None"),
      transportMonth: transportMonth || "",
      transportFee: resolvedTransportFee,
      transportOpted: Boolean(student.transportOpted || resolvedTransportFee > 0)
    };

    db.payments.unshift(paymentRecord);
    saveDatabase(db);

    const updatedStudentSummary = getStudentFeeSummary(student, db);
    res.status(201).json({
      payment: paymentRecord,
      studentSummary: updatedStudentSummary,
      schoolInfo: db.schoolInfo
    });
  } catch (err) {
    res.status(503).json({ error: 'Database write failed: ' + err.message });
  }
});

// Single Receipt View
app.get('/api/payments/:receiptNo', async (req, res) => {
  try {
    const db = await getDbState();
    const payment = db.payments.find(p => p.receiptNo === req.params.receiptNo);
    if (!payment) {
      return res.status(404).json({ error: "Receipt not found" });
    }
    const student = db.students.find(s => s.id === payment.studentId);
    const summary = student ? getStudentFeeSummary(student, db) : null;
    res.json({
      payment,
      student: summary,
      schoolInfo: db.schoolInfo
    });
  } catch (err) {
    res.status(503).json({ error: 'Database unavailable: ' + err.message });
  }
});

// Update payment entry (e.g., inline van month edit)
app.put('/api/payments/:id', async (req, res) => {
  try {
    if (pgDb.isPostgresEnabled) {
      const updated = await pgDb.updatePayment(req.params.id, req.body);
      if (!updated) return res.status(404).json({ error: "Payment record not found" });
      return res.json({ success: true, payment: updated });
    }
    const db = loadDatabase();
    const key = req.params.id;
    const idx = db.payments.findIndex(p => p.id === key || p.receiptNo === key);
    if (idx === -1) {
      return res.status(404).json({ error: "Payment record not found" });
    }
    const existing = db.payments[idx];
    const newAmount = req.body.amount !== undefined ? Number(req.body.amount) : Number(existing.amount);
    const updated = {
      ...existing,
      ...req.body,
      amount: newAmount,
      transportFee: req.body.transportFee !== undefined ? Number(req.body.transportFee) : (existing.transportFee ? newAmount : existing.transportFee)
    };
    db.payments[idx] = updated;
    saveDatabase(db);
    res.json({ success: true, payment: updated });
  } catch (err) {
    res.status(503).json({ error: 'Database write failed: ' + err.message });
  }
});

// Delete payment entry (e.g., clearing a van month)
app.delete('/api/payments/:id', async (req, res) => {
  try {
    if (pgDb.isPostgresEnabled) {
      const deleted = await pgDb.deletePayment(req.params.id);
      if (!deleted) return res.status(404).json({ error: "Payment record not found" });
      return res.json({ success: true });
    }
    const db = loadDatabase();
    const key = req.params.id;
    const before = db.payments.length;
    db.payments = db.payments.filter(p => p.id !== key && p.receiptNo !== key);
    if (db.payments.length === before) {
      return res.status(404).json({ error: "Payment record not found" });
    }
    saveDatabase(db);
    res.json({ success: true });
  } catch (err) {
    res.status(503).json({ error: 'Database delete failed: ' + err.message });
  }
});

// 5. WhatsApp Automated Fee Reminders & Notification System
app.get('/api/whatsapp/due-reminders', async (req, res) => {
  try {
    const db = await getDbState();
    const schoolInfo = db.schoolInfo || {
    name: "Senthilvel Vidyalaya School",
    address: "Pakkudi, Pudukottai",
    phone: "9789277169, 9445987169"
  };

  const studentsWithSummary = db.students.map(s => getStudentFeeSummary(s, db));
  const dueStudents = studentsWithSummary.filter(s => s.balanceDue > 0);

  const VAN_MONTHS_LIST = [
    'June', 'July', 'August', 'September', 'October', 'November', 
    'December', 'January', 'February', 'March', 'April'
  ];

  const TAMIL_MONTHS_MAP = {
    'June': 'ஜூன்', 'July': 'ஜூலை', 'August': 'ஆகஸ்ட்', 'September': 'செப்டம்பர்',
    'October': 'அக்டோபர்', 'November': 'நவம்பர்', 'December': 'டிசம்பர்',
    'January': 'ஜனவரி', 'February': 'பிப்ரவரி', 'March': 'மார்ச்', 'April': 'ஏப்ரல்'
  };

  const reminders = dueStudents.map(s => {
    const rawContact = String(s.contact || '').replace(/[^0-9]/g, '');
    let phone = rawContact;
    if (phone.length === 10) {
      phone = `91${phone}`;
    }

    // Van 11-month calculation:
    const studentVanPmts = db.payments.filter(p => 
      p.studentId === s.id && 
      (p.feeCategories && p.feeCategories.includes('Transport / Van Fees'))
    );

    const paidMonths = [];
    VAN_MONTHS_LIST.forEach(m => {
      if (studentVanPmts.some(p => 
        (p.transportMonth && p.transportMonth.toLowerCase().includes(m.toLowerCase())) ||
        (p.term && p.term.toLowerCase().includes(m.toLowerCase()))
      )) {
        paidMonths.push(m);
      }
    });

    const remainingMonths = s.transportOpted 
      ? VAN_MONTHS_LIST.filter(m => !paidMonths.includes(m))
      : [];

    const monthlyRate = Number(s.transportMonthlyFee || 0);
    const annualVanFee = Number(s.transportFee || (monthlyRate * 11));
    const vanPaid = Number(s.vanPaid || 0);
    const vanDue = Number(s.vanDue || 0);

    const engPaidMonthsStr = paidMonths.length > 0 ? paidMonths.join(', ') : 'None yet';
    const engRemMonthsStr = remainingMonths.length > 0 ? remainingMonths.join(', ') : (s.transportOpted ? 'Nil (Fully Paid)' : 'Not Opted');
    const tamilPaidMonthsStr = paidMonths.length > 0 ? paidMonths.map(m => TAMIL_MONTHS_MAP[m] || m).join(', ') : 'இதுவரை செலுத்தப்படவில்லை';
    const tamilRemMonthsStr = remainingMonths.length > 0 ? remainingMonths.map(m => TAMIL_MONTHS_MAP[m] || m).join(', ') : (s.transportOpted ? 'முழுவதும் செலுத்தப்பட்டது' : 'தேர்வு செய்யப்படவில்லை');

    let vanEngSection = '';
    let vanTamSection = '';

    if (s.transportOpted) {
      vanEngSection = 
`*VAN / TRANSPORTATION FEES (11-MONTH ACADEMIC YEAR):*
* Monthly Rate: ₹${monthlyRate}/month
* Total Annual Van Fee: ₹${annualVanFee.toLocaleString('en-IN')} (11 Months)
* Months Paid (${paidMonths.length}/11): ${engPaidMonthsStr}
* Van Paid Amount: ₹${vanPaid.toLocaleString('en-IN')}
* Remaining Due Months (${remainingMonths.length}/11): ${engRemMonthsStr}
* Pending Van Due: ₹${vanDue.toLocaleString('en-IN')}*`;

      vanTamSection = 
`*பள்ளி வேன் கட்டணம் (11 மாதங்கள்):*
* மாத கட்டணம்: ₹${monthlyRate}/மாதம்
* மொத்த ஆண்டு வேன் கட்டணம்: ₹${annualVanFee.toLocaleString('en-IN')} (11 மாதங்கள்)
* செலுத்தப்பட்ட மாதங்கள் (${paidMonths.length}/11): ${tamilPaidMonthsStr}
* செலுத்திய வேன் தொகை: ₹${vanPaid.toLocaleString('en-IN')}
* செலுத்த வேண்டிய மீதமுள்ள மாதங்கள் (${remainingMonths.length}/11): ${tamilRemMonthsStr}
* செலுத்த வேண்டிய வேன் நிலுவை: ₹${vanDue.toLocaleString('en-IN')}*`;
    } else {
      vanEngSection = `*VAN / TRANSPORTATION FEES:* Self Commute (Not Opted)`;
      vanTamSection = `*பள்ளி வேன் கட்டணம்:* சொந்தப் பயணம் (தேர்வு செய்யப்படவில்லை)`;
    }

    // Message 1: Clean English Format (No emojis causing question marks)
    const englishMessage = 
`*SENTHILVEL VIDYALAYA SCHOOL*
Pakkudi, Pudukottai | Contact: 9789277169, 9445987169
----------------------------------------
Dear Parent of *${s.name}* (Class: *${s.grade} - Sec ${s.section || 'A'}*, Roll No: *${s.rollNo || s.id}*),

Official Fee Status Update for Academic Year 2026-2027:

*SCHOOL ACADEMIC FEES:*
* Total School Fee: ₹${(s.netSchoolPayable || 0).toLocaleString('en-IN')}
* Paid Amount: ₹${(s.schoolPaid || 0).toLocaleString('en-IN')}
* Pending School Due: ₹${(s.schoolDue || 0).toLocaleString('en-IN')}*

${vanEngSection}

----------------------------------------
*TOTAL CONSOLIDATED SUMMARY:*
* Net Annual Payable: ₹${s.netPayable.toLocaleString('en-IN')}
* Total Paid to Date: ₹${s.totalPaid.toLocaleString('en-IN')}
*TOTAL BALANCE DUE: ₹${s.balanceDue.toLocaleString('en-IN')}*
----------------------------------------
Please settle the pending fee dues at the school office by Cash or UPI (GPay/PhonePe) at the earliest.
Contact: 9789277169 / 9445987169.
Thank you!
- Accounts Office, Senthilvel Vidyalaya School`;

    // Message 2: Clean Tamil Format (தமிழ் வடிவம்)
    const tamilMessage = 
`*செந்தில்வேல் வித்யாலயா பள்ளி (SENTHILVEL VIDYALAYA SCHOOL)*
பக்குடி, புதுக்கோட்டை | தொடர்பு: 9789277169, 9445987169
----------------------------------------
அன்புள்ள பெற்றோருக்கு வணக்கம்! மாணவர்/மாணவி: *${s.name}* (வகுப்பு: *${s.grade} - பிரிவு ${s.section || 'A'}*, எண்: *${s.rollNo || s.id}*),

2026-2027 கல்வியாண்டிற்கான கட்டண விபரம்:

*பள்ளி கல்விக் கட்டணம்:*
* மொத்த பள்ளி கட்டணம்: ₹${(s.netSchoolPayable || 0).toLocaleString('en-IN')}
* செலுத்திய தொகை: ₹${(s.schoolPaid || 0).toLocaleString('en-IN')}
* செலுத்த வேண்டிய பள்ளி நிலுவை: ₹${(s.schoolDue || 0).toLocaleString('en-IN')}*

${vanTamSection}

----------------------------------------
*ஒட்டுமொத்த கட்டண விபரம்:*
* ஆண்டு மொத்த கட்டணம்: ₹${s.netPayable.toLocaleString('en-IN')}
* இதுவரை செலுத்திய மொத்த தொகை: ₹${s.totalPaid.toLocaleString('en-IN')}
*மொத்த நிலுவைத் தொகை: ₹${s.balanceDue.toLocaleString('en-IN')}*
----------------------------------------
நிலுவையில் உள்ள கட்டணத்தை பள்ளி அலுவலகத்தில் ரொக்கமாகவோ அல்லது UPI (GPay/PhonePe) மூலமாகவோ செலுத்துமாறு கேட்டுக்கொள்கிறோம்.
தொடர்புக்கு: 9789277169 / 9445987169.
நன்றி!
- கணக்கு அலுவலகம், செந்தில்வேல் வித்யாலயா பள்ளி`;

    const whatsappUrlEnglish = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(englishMessage)}` : '';
    const whatsappUrlTamil = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(tamilMessage)}` : '';

    return {
      studentId: s.id,
      studentName: s.name,
      grade: s.grade,
      section: s.section,
      parentName: s.parentName,
      contact: s.contact,
      phone,
      schoolPaid: s.schoolPaid,
      schoolDue: s.schoolDue,
      vanPaid: s.vanPaid,
      vanDue: s.vanDue,
      totalPaid: s.totalPaid,
      balanceDue: s.balanceDue,
      boardingArea: s.boardingArea,
      transportType: s.transportType,
      message: englishMessage,
      englishMessage,
      tamilMessage,
      whatsappUrl: whatsappUrlEnglish,
      whatsappUrlEnglish,
      whatsappUrlTamil
    };
  });

  res.json({
    count: reminders.length,
    schoolInfo,
    reminders
  });
  } catch (err) {
    res.status(503).json({ error: 'Database unavailable: ' + err.message });
  }
});

app.post('/api/whatsapp/log', async (req, res) => {
  try {
    const { studentId, studentName, parentName, contact, amountDue, mode } = req.body;
    const logEntry = {
      id: `wa-${Date.now()}`,
      timestamp: new Date().toISOString(),
      studentId,
      studentName,
      parentName,
      contact,
      amountDue,
      mode: mode || "Due Reminder",
      status: "Sent"
    };

    if (pgDb.isPostgresEnabled) {
      const saved = await pgDb.insertWhatsappLog(logEntry);
      return res.json({ success: true, log: saved });
    }

    const db = loadDatabase();
    if (!db.whatsappLogs) {
      db.whatsappLogs = [];
    }
    db.whatsappLogs.unshift(logEntry);
    saveDatabase(db);
    res.json({ success: true, log: logEntry });
  } catch (err) {
    res.status(503).json({ error: 'Database write failed: ' + err.message });
  }
});

app.get('/api/whatsapp/logs', async (req, res) => {
  try {
    const db = await getDbState();
    res.json(db.whatsappLogs || []);
  } catch (err) {
    res.status(503).json({ error: 'Database unavailable: ' + err.message });
  }
});

// Table Headings persistence APIs (for double-click inline heading edits)
app.get('/api/table-headings', async (req, res) => {
  try {
    const db = await getDbState();
    res.json(db.tableHeadings || {});
  } catch (err) {
    res.status(503).json({ error: 'Database unavailable: ' + err.message });
  }
});

app.put('/api/table-headings', async (req, res) => {
  try {
    const { key, text } = req.body || {};
    if (!key) {
      return res.status(400).json({ error: "Heading key is required" });
    }
    if (pgDb.isPostgresEnabled) {
      const headings = await pgDb.upsertTableHeading(key, text);
      return res.json({ success: true, tableHeadings: headings });
    }
    const db = loadDatabase();
    if (!db.tableHeadings || typeof db.tableHeadings !== 'object') {
      db.tableHeadings = {};
    }
    if (text === null || text === undefined || String(text).trim() === '') {
      delete db.tableHeadings[key];
    } else {
      db.tableHeadings[key] = String(text).trim();
    }
    saveDatabase(db);
    res.json({ success: true, tableHeadings: db.tableHeadings });
  } catch (err) {
    res.status(503).json({ error: 'Database write failed: ' + err.message });
  }
});

// =============================================================
// Comprehensive Database Backup, Verification & Safe Restore APIs
// =============================================================

// Get full live database JSON
app.get('/api/database/backup', async (req, res) => {
  try {
    const db = await getDbState();
    res.json(db);
  } catch (err) {
    res.status(503).json({ error: 'Database unavailable: ' + err.message });
  }
});

// Download complete verified backup file with timestamp and metadata
app.get('/api/database/download', async (req, res) => {
  try {
    const db = await getDbState();
  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];
  const timeStr = now.toTimeString().split(' ')[0].replace(/:/g, '-');
  const filename = `senthilvel_vidyalaya_backup_${dateStr}_${timeStr}.json`;

  const vanPayments = (db.payments || []).filter(p => (p.feeCategories || []).includes('Transport / Van Fees'));
  const schoolPayments = (db.payments || []).filter(p => (p.feeCategories || []).includes('School Academic Fees'));
  const totalAmount = (db.payments || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const payload = {
    backupMetadata: {
      system: "Senthilvel Vidyalaya School - Fees Management System",
      academicYear: db.schoolInfo?.academicYear || "2026-2027",
      backupVersion: "2.0",
      backupDate: now.toISOString(),
      exportedAt: now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
      studentCount: db.students.length,
      paymentCount: (db.payments || []).length,
      vanPaymentCount: vanPayments.length,
      schoolPaymentCount: schoolPayments.length,
      totalAmountCollected: totalAmount
    },
    ...db
  };

  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Type', 'application/json');
  res.send(JSON.stringify(payload, null, 2));
  } catch (err) {
    res.status(503).json({ error: 'Database unavailable: ' + err.message });
  }
});

// List all server-side historical and automatic backups
app.get('/api/database/backups', (req, res) => {
  try {
    if (!fs.existsSync(BACKUPS_DIR)) {
      return res.json({ backups: [] });
    }
    const files = fs.readdirSync(BACKUPS_DIR).filter(f => f.endsWith('.json')).sort().reverse();
    const backupList = files.slice(0, 25).map(file => {
      const fullPath = path.join(BACKUPS_DIR, file);
      const stat = fs.statSync(fullPath);
      let preview = {};
      try {
        const content = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        const pList = content.payments || [];
        preview = {
          studentCount: (content.students || []).length,
          paymentCount: pList.length,
          vanCount: pList.filter(p => (p.feeCategories || []).includes('Transport / Van Fees')).length,
          schoolCount: pList.filter(p => (p.feeCategories || []).includes('School Academic Fees')).length,
          totalAmount: pList.reduce((s, p) => s + (Number(p.amount) || 0), 0)
        };
      } catch (e) {}

      return {
        filename: file,
        sizeBytes: stat.size,
        sizeFormatted: (stat.size / 1024).toFixed(1) + ' KB',
        createdAt: stat.mtime.toISOString(),
        formattedTime: stat.mtime.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
        ...preview
      };
    });
    res.json({ backups: backupList });
  } catch (err) {
    res.status(500).json({ error: "Failed to list backups: " + err.message });
  }
});

// Securely download a specific historical backup from server
app.get('/api/database/backups/:filename', (req, res) => {
  try {
    const filename = path.basename(req.params.filename);
    const filepath = path.join(BACKUPS_DIR, filename);
    if (!fs.existsSync(filepath)) {
      return res.status(404).json({ error: "Backup file not found" });
    }
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/json');
    res.sendFile(filepath);
  } catch (err) {
    res.status(500).json({ error: "Failed to download backup: " + err.message });
  }
});

// Download encrypted backup file (AES-256-GCM)
app.get('/api/database/download-encrypted', async (req, res) => {
  try {
    const db = await getDbState();
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0];
    const timeStr = now.toTimeString().split(' ')[0].replace(/:/g, '-');
    const filename = `senthilvel_vidyalaya_encrypted_${dateStr}_${timeStr}.enc.json`;
    const encryptedContent = auth.encryptBackupJson(db);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/json');
    res.send(encryptedContent);
  } catch (err) {
    res.status(503).json({ error: 'Encrypted backup failed: ' + err.message });
  }
});

// Pre-Restore Validation Endpoint (Does NOT modify database; supports plain or encrypted backups)
app.post('/api/database/validate-backup', async (req, res) => {
  try {
    let data = req.body;
    if (data && data.encrypted === true) {
      data = auth.decryptBackupJson(data);
    }
    if (!data || typeof data !== 'object') {
      return res.status(400).json({ valid: false, error: "Invalid backup: Payload must be a JSON object" });
    }
    if (!data.students || !Array.isArray(data.students)) {
      return res.status(400).json({ valid: false, error: "Invalid backup: Missing or invalid 'students' array" });
    }
    if (data.students.length === 0) {
      return res.status(400).json({ valid: false, error: "Invalid backup: 'students' list is empty. Refusing empty backup." });
    }

    // Validate essential student attributes
    const invalidSample = data.students.find(s => !s.id || !s.name || !s.grade);
    if (invalidSample) {
      return res.status(400).json({ valid: false, error: `Invalid student structure detected (e.g. missing id/name/grade).` });
    }

    const currentDb = await getDbState();
    const payments = Array.isArray(data.payments) ? data.payments : [];
    const vanPayments = payments.filter(p => (p.feeCategories || []).includes('Transport / Van Fees'));
    const schoolPayments = payments.filter(p => (p.feeCategories || []).includes('School Academic Fees'));
    const totalAmount = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const currentVan = (currentDb.payments || []).filter(p => (p.feeCategories || []).includes('Transport / Van Fees'));
    const currentSchool = (currentDb.payments || []).filter(p => (p.feeCategories || []).includes('School Academic Fees'));
    const currentTotal = (currentDb.payments || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    res.json({
      valid: true,
      message: "Backup file is valid and verified safe for restoration.",
      backupSummary: {
        studentCount: data.students.length,
        paymentCount: payments.length,
        vanPaymentCount: vanPayments.length,
        schoolPaymentCount: schoolPayments.length,
        totalFeesAmount: totalAmount,
        academicYear: data.schoolInfo?.academicYear || '2026-2027',
        backupDate: data.backupMetadata?.backupDate || data.lastUpdated || 'Present'
      },
      currentLiveSummary: {
        studentCount: currentDb.students.length,
        paymentCount: (currentDb.payments || []).length,
        vanPaymentCount: currentVan.length,
        schoolPaymentCount: currentSchool.length,
        totalFeesAmount: currentTotal
      }
    });
  } catch (err) {
    res.status(500).json({ valid: false, error: "Validation failed: " + err.message });
  }
});

// Safe Atomic Restore with Pre-Restore Snapshot & Rollback Protection (supports plain or encrypted)
app.post('/api/database/restore', async (req, res) => {
  let preRestoreSnapshot = null;
  try {
    let data = req.body;
    if (data && data.encrypted === true) {
      data = auth.decryptBackupJson(data);
    }
    if (!data.students || !Array.isArray(data.students) || data.students.length === 0) {
      return res.status(400).json({ error: "Invalid backup data: missing or empty students list" });
    }
    const invalidStudent = data.students.find(s => !s.id || !s.name || !s.grade);
    if (invalidStudent) {
      return res.status(400).json({ error: "Invalid backup data: some student records lack required fields" });
    }

    // 1. Take immediate pre-restore snapshot of existing database before modifying
    preRestoreSnapshot = await createAutomaticBackup('pre_restore');

    // Clean data object (strip outer metadata wrapper if present)
    const dbToSave = {
      feeColumns: data.feeColumns || defaultFeeColumns,
      feeStructures: data.feeStructures || initialFeeStructures,
      students: data.students,
      payments: data.payments || [],
      transportAreas: data.transportAreas || defaultTransportAreas,
      schoolInfo: data.schoolInfo || {
        name: "Senthilvel Vidyalaya School",
        address: "Pakkudi, Pudukottai",
        phone: "9789277169, 9445987169",
        academicYear: "2026-2027"
      },
      tableHeadings: data.tableHeadings || {},
      lastUpdated: new Date().toISOString()
    };

    if (pgDb.isPostgresEnabled) {
      await pgDb.restoreDatabaseTransactional(dbToSave);
      const verifiedDb = await pgDb.loadFullDatabase();
      if (!verifiedDb.students || verifiedDb.students.length !== dbToSave.students.length) {
        throw new Error("Verification mismatch: Restored student count does not match!");
      }
      return res.json({
        success: true,
        message: "Neon PostgreSQL database restored and verified successfully!",
        studentCount: verifiedDb.students.length,
        paymentCount: (verifiedDb.payments || []).length,
        snapshotTaken: preRestoreSnapshot ? preRestoreSnapshot.filename : null
      });
    }

    // 2. Save database atomically
    saveDatabase(dbToSave);

    // 3. Sync seed_students.json
    try {
      const seedFile = path.join(__dirname, 'seed_students.json');
      fs.writeFileSync(seedFile, JSON.stringify(dbToSave.students, null, 2), 'utf8');
    } catch(e){}

    // 4. Verify written database
    const verifiedDb = loadDatabase();
    if (!verifiedDb.students || verifiedDb.students.length !== dbToSave.students.length) {
      throw new Error("Verification mismatch: Restored student count does not match database file!");
    }

    res.json({
      success: true,
      message: "Database restored and verified successfully!",
      studentCount: verifiedDb.students.length,
      paymentCount: (verifiedDb.payments || []).length,
      snapshotTaken: preRestoreSnapshot ? preRestoreSnapshot.filename : null
    });
  } catch (err) {
    console.error("Database restore failed:", err);
    if (!pgDb.isPostgresEnabled && preRestoreSnapshot && fs.existsSync(preRestoreSnapshot.filepath)) {
      try {
        const rollbackData = JSON.parse(fs.readFileSync(preRestoreSnapshot.filepath, 'utf8'));
        saveDatabase(rollbackData);
        console.warn("Restored original database from safety snapshot after failure");
      } catch (rollbackErr) {
        console.error("Rollback failed:", rollbackErr);
      }
    }
    res.status(500).json({ error: "Failed to restore database: " + err.message + " (Original data preserved safely)" });
  }
});

// Guarded reset demo data API (Requires confirmation, creates safety backup first)
app.post('/api/reset-data', async (req, res) => {
  const confirmHeader = req.headers['x-confirm-reset'];
  if (confirmHeader !== 'CONFIRM_RESET_ALL_DATA') {
    return res.status(403).json({ error: "Reset requires explicit authorization header to prevent accidental data loss." });
  }
  if (pgDb.isPostgresEnabled) {
    return res.status(403).json({ error: "Reset is disabled in production PostgreSQL mode to protect school records." });
  }

  // Always take a backup before any reset
  await createAutomaticBackup('pre_reset');

  if (fs.existsSync(DB_FILE)) {
    fs.unlinkSync(DB_FILE);
  }
  const data = loadDatabase();
  res.json({ success: true, message: "Database reset to defaults", data });
});

// Start server
app.listen(PORT, () => {
  console.log(`Senthilvel Vidyalaya School Fees System running at http://localhost:${PORT} [DB: ${pgDb.isPostgresEnabled ? 'Neon PostgreSQL' : 'Local JSON'}]`);
});
