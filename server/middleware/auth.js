const jwt = require('jsonwebtoken');
const { getPool } = require('../database');

async function verifyToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ success: false, message: 'لم يتم توفير رمز المصادقة' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const db = getPool();
    const [users] = await db.execute(
      'SELECT id, name, phone, email, role, city, donor_type, license_number, status FROM users WHERE id = ?',
      [decoded.id]
    );

    if (users.length === 0) {
      return res.status(401).json({ success: false, message: 'المستخدم غير موجود' });
    }

    if (users[0].status === 'banned') {
      return res.status(403).json({ success: false, message: 'تم حظر حسابك. تواصل مع الإدارة.' });
    }

    req.user = users[0];
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً' });
    }
    return res.status(401).json({ success: false, message: 'رمز مصادقة غير صالح' });
  }
}

module.exports = { verifyToken };
