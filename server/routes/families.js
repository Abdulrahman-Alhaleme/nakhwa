const express = require('express');
const { getPool, calculatePriorityScore } = require('../database');
const { verifyToken } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');

const router = express.Router();

// POST /api/families/request - تقديم طلب مساعدة
router.post('/request', verifyToken, requireRole('family'), async (req, res) => {
  try {
    const {
      family_size, children_count, elderly_count, disabled_count,
      has_disability, has_chronic_illness, has_breadwinner,
      housing_type, rent_amount, monthly_income,
      help_types, description
    } = req.body;

    if (!family_size || !housing_type || !description || !help_types) {
      return res.status(400).json({ success: false, message: 'جميع الحقول الأساسية مطلوبة' });
    }

    if (!Array.isArray(help_types) || help_types.length === 0) {
      return res.status(400).json({ success: false, message: 'يجب تحديد نوع المساعدة المطلوبة' });
    }

    if (description.trim().length < 20) {
      return res.status(400).json({ success: false, message: 'يرجى كتابة وصف أوضح للحالة (20 حرف على الأقل)' });
    }

    const db = getPool();

    // منع تقديم طلب إضافي إذا كان هناك طلب نشط
    const [existing] = await db.execute(
      `SELECT id FROM family_requests WHERE user_id = ? AND status NOT IN ('rejected','completed') LIMIT 1`,
      [req.user.id]
    );
    if (existing.length > 0) {
      return res.status(409).json({ success: false, message: 'لديك طلب مساعدة نشط بالفعل. لا يمكن تقديم طلب جديد حتى يتم إنهاء الطلب الحالي.' });
    }

    const scoreData = {
      monthly_income, family_size, children_count, elderly_count,
      has_disability, has_chronic_illness, has_breadwinner, housing_type
    };
    const priority_score = calculatePriorityScore(scoreData);

    const [result] = await db.execute(`
      INSERT INTO family_requests
        (user_id, family_size, children_count, elderly_count, disabled_count,
         has_disability, has_chronic_illness, has_breadwinner,
         housing_type, rent_amount, monthly_income, help_types, description, priority_score)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      req.user.id,
      parseInt(family_size),
      parseInt(children_count) || 0,
      parseInt(elderly_count) || 0,
      parseInt(disabled_count) || 0,
      has_disability ? 1 : 0,
      has_chronic_illness ? 1 : 0,
      has_breadwinner !== false && has_breadwinner !== 0 ? 1 : 0,
      housing_type,
      rent_amount ? parseFloat(rent_amount) : null,
      parseFloat(monthly_income) || 0,
      JSON.stringify(help_types),
      description.trim(),
      priority_score
    ]);

    await db.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
      [req.user.id, 'تم استلام طلبك', 'تم استلام طلب المساعدة الخاص بك وهو الآن قيد المراجعة من قبل الإدارة.', 'status_change']
    );

    res.status(201).json({
      success: true,
      message: 'تم تقديم طلب المساعدة بنجاح وهو قيد المراجعة',
      requestId: result.insertId,
      priorityScore: priority_score
    });
  } catch (err) {
    console.error('Create request error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// GET /api/families/my-requests
router.get('/my-requests', verifyToken, requireRole('family'), async (req, res) => {
  try {
    const db = getPool();
    const [requests] = await db.execute(
      `SELECT r.*,
        (SELECT COUNT(*) FROM documents WHERE request_id = r.id) as doc_count,
        (SELECT COUNT(*) FROM donations WHERE request_id = r.id) as donation_count
       FROM family_requests r WHERE r.user_id = ? ORDER BY r.created_at DESC`,
      [req.user.id]
    );

    for (let r of requests) {
      if (r.help_types && typeof r.help_types === 'string') {
        try { r.help_types = JSON.parse(r.help_types); } catch (e) { r.help_types = []; }
      }
    }

    res.json({ success: true, requests });
  } catch (err) {
    console.error('Get requests error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// GET /api/families/request/:id
router.get('/request/:id', verifyToken, requireRole('family'), async (req, res) => {
  try {
    const db = getPool();
    const [requests] = await db.execute(
      'SELECT * FROM family_requests WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );

    if (requests.length === 0) {
      return res.status(404).json({ success: false, message: 'الطلب غير موجود' });
    }

    const request = requests[0];
    if (request.help_types && typeof request.help_types === 'string') {
      try { request.help_types = JSON.parse(request.help_types); } catch (e) { request.help_types = []; }
    }

    const [documents] = await db.execute(
      'SELECT id, original_name, file_type, file_size, uploaded_at FROM documents WHERE request_id = ?',
      [request.id]
    );

    const [donations] = await db.execute(
      `SELECT d.status, d.pledge_date, d.completion_date
       FROM donations d WHERE d.request_id = ?`,
      [request.id]
    );

    res.json({ success: true, request, documents, donations });
  } catch (err) {
    console.error('Get request error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// GET /api/families/stats
router.get('/stats', verifyToken, requireRole('family'), async (req, res) => {
  try {
    const db = getPool();
    const [requests] = await db.execute(
      'SELECT status, COUNT(*) as count FROM family_requests WHERE user_id = ? GROUP BY status',
      [req.user.id]
    );
    const [notifications] = await db.execute(
      'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0',
      [req.user.id]
    );
    res.json({ success: true, requestStats: requests, unreadCount: notifications[0].count });
  } catch (err) {
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

module.exports = router;
