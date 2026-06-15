const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
require('dotenv').config();

let pool;

function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'sanad_db',
      port: parseInt(process.env.DB_PORT) || 3306,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      charset: 'utf8mb4',
      timezone: '+03:00'
    });
  }
  return pool;
}

async function initializeDatabase() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    port: parseInt(process.env.DB_PORT) || 3306,
    charset: 'utf8mb4'
  });

  const dbName = process.env.DB_NAME || 'sanad_db';

  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await connection.query(`USE \`${dbName}\``);

  await connection.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT PRIMARY KEY AUTO_INCREMENT,
      name VARCHAR(255) NOT NULL,
      phone VARCHAR(20) NOT NULL UNIQUE,
      email VARCHAR(255) UNIQUE,
      password VARCHAR(255) NOT NULL,
      role ENUM('family','donor','admin') NOT NULL DEFAULT 'family',
      city VARCHAR(100),
      donor_type ENUM('individual','charity'),
      license_number VARCHAR(100),
      status ENUM('active','banned') NOT NULL DEFAULT 'active',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await connection.query(`
    CREATE TABLE IF NOT EXISTS family_requests (
      id INT PRIMARY KEY AUTO_INCREMENT,
      user_id INT NOT NULL,
      family_size INT NOT NULL DEFAULT 1,
      children_count INT NOT NULL DEFAULT 0,
      elderly_count INT NOT NULL DEFAULT 0,
      disabled_count INT NOT NULL DEFAULT 0,
      has_disability TINYINT(1) NOT NULL DEFAULT 0,
      has_chronic_illness TINYINT(1) NOT NULL DEFAULT 0,
      has_breadwinner TINYINT(1) NOT NULL DEFAULT 1,
      housing_type ENUM('owned','rented') NOT NULL DEFAULT 'owned',
      rent_amount DECIMAL(10,2) DEFAULT NULL,
      monthly_income DECIMAL(10,2) DEFAULT 0,
      help_types JSON,
      description TEXT NOT NULL,
      status ENUM('pending','needs_docs','approved','rejected','pledged','completed') NOT NULL DEFAULT 'pending',
      priority_score INT NOT NULL DEFAULT 0,
      admin_notes TEXT,
      rejection_reason TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await connection.query(`
    CREATE TABLE IF NOT EXISTS documents (
      id INT PRIMARY KEY AUTO_INCREMENT,
      request_id INT NOT NULL,
      user_id INT NOT NULL,
      original_name VARCHAR(255) NOT NULL,
      file_name VARCHAR(255) NOT NULL,
      file_path VARCHAR(500) NOT NULL,
      file_type VARCHAR(100),
      file_size INT DEFAULT 0,
      uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (request_id) REFERENCES family_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await connection.query(`
    CREATE TABLE IF NOT EXISTS donations (
      id INT PRIMARY KEY AUTO_INCREMENT,
      donor_id INT NOT NULL,
      request_id INT NOT NULL,
      status ENUM('pledged','in_progress','completed','cancelled') NOT NULL DEFAULT 'pledged',
      pledge_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      completion_date TIMESTAMP NULL,
      notes TEXT,
      FOREIGN KEY (donor_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (request_id) REFERENCES family_requests(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await connection.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INT PRIMARY KEY AUTO_INCREMENT,
      user_id INT NOT NULL,
      title VARCHAR(255) NOT NULL,
      message TEXT NOT NULL,
      type ENUM('status_change','new_pledge','document_request','general') NOT NULL DEFAULT 'general',
      is_read TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await connection.end();
  console.log('✅ Database and tables initialized');
}

async function seedDatabase() {
  const db = getPool();

  const [existing] = await db.execute('SELECT id FROM users WHERE role = ? LIMIT 1', ['admin']);
  if (existing.length > 0) {
    console.log('ℹ️  Seed data already exists, skipping');
    return;
  }

  const adminPass = await bcrypt.hash('admin123', 10);
  const familyPass = await bcrypt.hash('family123', 10);
  const donorPass = await bcrypt.hash('donor123', 10);
  const charityPass = await bcrypt.hash('charity123', 10);

  await db.execute(`
    INSERT INTO users (name, phone, email, password, role, city, donor_type, license_number) VALUES
    (?, ?, ?, ?, 'admin', 'عمان', NULL, NULL),
    (?, ?, ?, ?, 'family', 'عمان', NULL, NULL),
    (?, ?, ?, ?, 'family', 'إربد', NULL, NULL),
    (?, ?, ?, ?, 'donor', 'عمان', 'individual', NULL),
    (?, ?, ?, ?, 'donor', 'الزرقاء', 'charity', ?)
  `, [
    'مشرف النظام', '0700000001', 'admin@sanad.com', adminPass,
    'أم محمد العمري', '0700000002', 'family1@test.com', familyPass,
    'أبو خالد الزيود', '0700000003', 'family2@test.com', familyPass,
    'أحمد السالم', '0700000004', 'donor1@test.com', donorPass,
    'جمعية الخير للعمل الإنساني', '0700000005', 'charity@test.com', charityPass, 'CH-2024-001'
  ]);

  const [users] = await db.execute('SELECT id, role, email FROM users ORDER BY id');
  const family1 = users.find(u => u.email === 'family1@test.com');
  const family2 = users.find(u => u.email === 'family2@test.com');
  const donor1 = users.find(u => u.email === 'donor1@test.com');

  if (family1) {
    const helpTypes1 = JSON.stringify(['food', 'financial', 'medical']);
    await db.execute(`
      INSERT INTO family_requests
        (user_id, family_size, children_count, elderly_count, disabled_count,
         has_disability, has_chronic_illness, has_breadwinner,
         housing_type, rent_amount, monthly_income, help_types, description, status, priority_score)
      VALUES (?, 6, 3, 1, 1, 1, 0, 0, 'rented', 150.00, 180.00, ?, ?, 'approved', 100)
    `, [
      family1.id, helpTypes1,
      'أسرة مؤلفة من 6 أشخاص يعيشون في ظروف صعبة جداً. لدينا طفل يعاني من إعاقة جسدية يحتاج إلى علاج مستمر ومصاريف باهظة. الأب توفي منذ سنتين والأم تعمل بأعمال منزلية بسيطة لا تكفي لتغطية الاحتياجات الأساسية من طعام ودواء وإيجار.'
    ]);

    await db.execute(`
      INSERT INTO notifications (user_id, title, message, type) VALUES
      (?, ?, ?, 'status_change')
    `, [family1.id, 'تم اعتماد طلبك', 'تمت مراجعة طلب المساعدة الخاص بك واعتماده. سيتواصل معك المتبرعون قريباً.']);
  }

  if (family2) {
    const helpTypes2 = JSON.stringify(['rent', 'food']);
    await db.execute(`
      INSERT INTO family_requests
        (user_id, family_size, children_count, elderly_count, disabled_count,
         has_disability, has_chronic_illness, has_breadwinner,
         housing_type, rent_amount, monthly_income, help_types, description, status, priority_score)
      VALUES (?, 4, 2, 0, 0, 0, 1, 1, 'rented', 120.00, 250.00, ?, ?, 'pending', 55)
    `, [
      family2.id, helpTypes2,
      'أسرة من 4 أفراد، الزوج مريض ولا يستطيع العمل بشكل كامل بسبب مرض مزمن. الدخل غير كافٍ لتغطية الإيجار والمصاريف الأساسية. نحتاج مساعدة في الإيجار وتوفير الغذاء.'
    ]);
  }

  if (donor1 && family1) {
    const [requests] = await db.execute('SELECT id FROM family_requests WHERE user_id = ? LIMIT 1', [family1.id]);
    if (requests.length > 0) {
      await db.execute(`
        INSERT INTO donations (donor_id, request_id, status, notes) VALUES (?, ?, 'pledged', ?)
      `, [donor1.id, requests[0].id, 'متبرع ملتزم بتقديم مساعدة غذائية وجزء من الإيجار للشهر القادم']);
    }
  }

  console.log('✅ Seed data inserted successfully');
}

function calculatePriorityScore(data) {
  let score = 0;
  const income = parseFloat(data.monthly_income) || 0;
  const familySize = parseInt(data.family_size) || 1;
  const childrenCount = parseInt(data.children_count) || 0;
  const elderlyCount = parseInt(data.elderly_count) || 0;
  const hasDisability = data.has_disability == 1 || data.has_disability === true;
  const hasChronicIllness = data.has_chronic_illness == 1 || data.has_chronic_illness === true;
  const hasBreadwinner = data.has_breadwinner == 1 || data.has_breadwinner === true;
  const housingType = data.housing_type;

  if (income < 200) score += 30;
  else if (income < 400) score += 15;

  if (familySize > 5) score += 15;
  else if (familySize > 3) score += 8;

  if (hasDisability || hasChronicIllness) score += 20;

  if (housingType === 'rented') score += 10;

  if (!hasBreadwinner) score += 25;

  if (childrenCount > 3) score += 5;
  if (elderlyCount > 0) score += 5;

  return Math.min(score, 110);
}

module.exports = { initializeDatabase, seedDatabase, getPool, calculatePriorityScore };
