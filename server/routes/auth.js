const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getPool } = require('../database');
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, phone, email, password, role, city, donor_type, license_number } = req.body;

    if (!name || !phone || !password || !role) {
      return res.status(400).json({ success: false, message: 'الاسم ورقم الهاتف وكلمة المرور والدور مطلوبة' });
    }

    if (!['family', 'donor'].includes(role)) {
      return res.status(400).json({ success: false, message: 'نوع الحساب غير صالح' });
    }

    const phoneRegex = /^[0-9]{10,15}$/;
    if (!phoneRegex.test(phone.replace(/\s+/g, ''))) {
      return res.status(400).json({ success: false, message: 'رقم الهاتف غير صالح' });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
    }

    if (role === 'donor' && donor_type === 'charity' && !license_number) {
      return res.status(400).json({ success: false, message: 'رقم الترخيص مطلوب للجمعيات الخيرية' });
    }

    const db = getPool();

    const [phoneCheck] = await db.execute('SELECT id FROM users WHERE phone = ?', [phone]);
    if (phoneCheck.length > 0) {
      return res.status(409).json({ success: false, message: 'رقم الهاتف مسجل مسبقاً' });
    }

    if (email) {
      const [emailCheck] = await db.execute('SELECT id FROM users WHERE email = ?', [email]);
      if (emailCheck.length > 0) {
        return res.status(409).json({ success: false, message: 'البريد الإلكتروني مسجل مسبقاً' });
      }
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const [result] = await db.execute(
      'INSERT INTO users (name, phone, email, password, role, city, donor_type, license_number) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [name, phone, email || null, hashedPassword, role, city || null, donor_type || null, license_number || null]
    );

    await db.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
      [result.insertId, 'مرحباً بك في سَنَد', `أهلاً ${name}، تم إنشاء حسابك بنجاح. ${role === 'family' ? 'يمكنك الآن تقديم طلب مساعدة.' : 'يمكنك الآن تصفح الحالات المعتمدة والمساعدة.'}`, 'general']
    );

    const token = jwt.sign(
      { id: result.insertId, role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
    );

    const [newUser] = await db.execute(
      'SELECT id, name, phone, email, role, city, donor_type, license_number, status FROM users WHERE id = ?',
      [result.insertId]
    );

    res.status(201).json({
      success: true,
      message: 'تم إنشاء الحساب بنجاح',
      token,
      user: newUser[0]
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { phone, email, password } = req.body;

    if ((!phone && !email) || !password) {
      return res.status(400).json({ success: false, message: 'رقم الهاتف/البريد وكلمة المرور مطلوبان' });
    }

    const db = getPool();
    let query = 'SELECT * FROM users WHERE ';
    let param;

    if (email) {
      query += 'email = ?';
      param = email;
    } else {
      query += 'phone = ?';
      param = phone;
    }

    const [users] = await db.execute(query, [param]);

    if (users.length === 0) {
      return res.status(401).json({ success: false, message: 'بيانات الدخول غير صحيحة' });
    }

    const user = users[0];

    if (user.status === 'banned') {
      return res.status(403).json({ success: false, message: 'تم حظر حسابك. تواصل مع الإدارة.' });
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return res.status(401).json({ success: false, message: 'بيانات الدخول غير صحيحة' });
    }

    const token = jwt.sign(
      { id: user.id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
    );

    const { password: _, ...userWithoutPassword } = user;

    res.json({
      success: true,
      message: 'تم تسجيل الدخول بنجاح',
      token,
      user: userWithoutPassword
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// GET /api/auth/me
router.get('/me', verifyToken, async (req, res) => {
  try {
    const db = getPool();
    const [unread] = await db.execute(
      'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0',
      [req.user.id]
    );
    res.json({
      success: true,
      user: req.user,
      unreadNotifications: unread[0].count
    });
  } catch (err) {
    console.error('Me error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// GET /api/auth/notifications
router.get('/notifications', verifyToken, async (req, res) => {
  try {
    const db = getPool();
    const [notifications] = await db.execute(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20',
      [req.user.id]
    );
    res.json({ success: true, notifications });
  } catch (err) {
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// PUT /api/auth/notifications/read
router.put('/notifications/read', verifyToken, async (req, res) => {
  try {
    const db = getPool();
    await db.execute('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
    res.json({ success: true, message: 'تم تحديد جميع الإشعارات كمقروءة' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

module.exports = router;
