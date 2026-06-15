require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const rateLimit = require('express-rate-limit');
const { initializeDatabase, seedDatabase } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Rate limiting
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: { success: false, message: 'طلبات كثيرة جداً، يرجى المحاولة لاحقاً' }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'محاولات دخول كثيرة، يرجى الانتظار 15 دقيقة' }
});

app.use(globalLimiter);
app.use(cors({ origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE'], allowedHeaders: ['Content-Type', 'Authorization'] }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, '../public')));

// Routes
app.use('/api/auth', authLimiter, require('./routes/auth'));
app.use('/api/families', require('./routes/families'));
app.use('/api/donors', require('./routes/donors'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/uploads', require('./routes/uploads'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'منصة سَنَد تعمل بشكل سليم', timestamp: new Date().toISOString() });
});

// Serve public stats (no auth needed for landing page)
app.get('/api/public/stats', async (req, res) => {
  try {
    const { getPool } = require('./database');
    const db = getPool();
    const [[families]] = await db.execute('SELECT COUNT(*) as count FROM users WHERE role = "family"');
    const [[donors]] = await db.execute('SELECT COUNT(*) as count FROM users WHERE role = "donor"');
    const [[completed]] = await db.execute(`SELECT COUNT(*) as count FROM family_requests WHERE status = 'completed'`);
    const [[approved]] = await db.execute(`SELECT COUNT(*) as count FROM family_requests WHERE status IN ('approved','pledged','completed')`);

    res.json({
      success: true,
      stats: {
        families: families.count,
        donors: donors.count,
        completed: completed.count,
        approved: approved.count
      }
    });
  } catch (err) {
    res.json({ success: true, stats: { families: 0, donors: 0, completed: 0, approved: 0 } });
  }
});

// SPA fallback - serve index.html for non-API routes
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    res.sendFile(path.join(__dirname, '../public/index.html'));
  } else {
    res.status(404).json({ success: false, message: 'المسار غير موجود' });
  }
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ success: false, message: 'حدث خطأ غير متوقع في الخادم' });
});

async function startServer() {
  try {
    console.log('🚀 بدء تشغيل منصة سَنَد...');
    await initializeDatabase();
    await seedDatabase();
    app.listen(PORT, () => {
      console.log(`\n✅ السيرفر يعمل على: http://localhost:${PORT}`);
      console.log(`\n📋 بيانات الدخول التجريبية:`);
      console.log(`   🔑 الأدمن:    admin@sanad.com    / admin123`);
      console.log(`   👨‍👩‍👧 أسرة:      family1@test.com  / family123`);
      console.log(`   💚 متبرع:     donor1@test.com    / donor123`);
      console.log(`   🏛️  جمعية:     charity@test.com   / charity123`);
    });
  } catch (err) {
    console.error('❌ فشل في تشغيل السيرفر:', err.message);
    if (err.code === 'ECONNREFUSED') {
      console.error('   تأكد أن MySQL يعمل على المنفذ', process.env.DB_PORT || 3306);
    }
    process.exit(1);
  }
}

startServer();
