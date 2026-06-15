const express = require('express');
const { getPool } = require('../database');
const { verifyToken } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');

const router = express.Router();

// GET /api/donors/cases - تصفح الحالات المعتمدة
router.get('/cases', verifyToken, requireRole('donor'), async (req, res) => {
  try {
    const db = getPool();
    const { help_type, city, min_family_size, max_family_size, min_priority, page = 1, limit = 12 } = req.query;

    let conditions = [`r.status IN ('approved', 'pledged')`];
    let params = [];

    if (help_type) {
      conditions.push(`JSON_CONTAINS(r.help_types, JSON_QUOTE(?))`);
      params.push(help_type);
    }

    if (city) {
      conditions.push(`u.city = ?`);
      params.push(city);
    }

    if (min_family_size) {
      conditions.push(`r.family_size >= ?`);
      params.push(parseInt(min_family_size));
    }

    if (max_family_size) {
      conditions.push(`r.family_size <= ?`);
      params.push(parseInt(max_family_size));
    }

    if (min_priority) {
      conditions.push(`r.priority_score >= ?`);
      params.push(parseInt(min_priority));
    }

    const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';
    const limitNum = Math.min(Math.max(parseInt(limit) || 12, 1), 50);
    const offsetNum = (Math.max(parseInt(page) || 1, 1) - 1) * limitNum;

    const [cases] = await db.execute(`
      SELECT
        r.id,
        r.family_size,
        r.children_count,
        r.elderly_count,
        r.disabled_count,
        r.has_disability,
        r.has_chronic_illness,
        r.housing_type,
        r.help_types,
        r.description,
        r.status,
        r.priority_score,
        r.created_at,
        u.city,
        (SELECT COUNT(*) FROM donations d WHERE d.request_id = r.id AND d.status != 'cancelled') as pledge_count
      FROM family_requests r
      JOIN users u ON r.user_id = u.id
      ${whereClause}
      ORDER BY r.priority_score DESC, r.created_at ASC
      LIMIT ${limitNum} OFFSET ${offsetNum}
    `, params);

    const [countResult] = await db.execute(`
      SELECT COUNT(*) as total
      FROM family_requests r
      JOIN users u ON r.user_id = u.id
      ${whereClause}
    `, params);

    for (let c of cases) {
      if (c.help_types && typeof c.help_types === 'string') {
        try { c.help_types = JSON.parse(c.help_types); } catch (e) { c.help_types = []; }
      }
      // اختصار الوصف للخصوصية
      if (c.description && c.description.length > 200) {
        c.description = c.description.substring(0, 200) + '...';
      }
    }

    res.json({
      success: true,
      cases,
      pagination: {
        total: countResult[0].total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(countResult[0].total / parseInt(limit))
      }
    });
  } catch (err) {
    console.error('Get cases error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// GET /api/donors/case/:id - تفاصيل حالة معينة
router.get('/case/:id', verifyToken, requireRole('donor'), async (req, res) => {
  try {
    const db = getPool();
    const [cases] = await db.execute(`
      SELECT
        r.id, r.family_size, r.children_count, r.elderly_count, r.disabled_count,
        r.has_disability, r.has_chronic_illness, r.has_breadwinner, r.housing_type,
        r.help_types, r.description, r.status, r.priority_score, r.created_at,
        u.city
      FROM family_requests r
      JOIN users u ON r.user_id = u.id
      WHERE r.id = ? AND r.status IN ('approved','pledged')
    `, [req.params.id]);

    if (cases.length === 0) {
      return res.status(404).json({ success: false, message: 'الحالة غير موجودة أو غير متاحة' });
    }

    const c = cases[0];
    if (c.help_types && typeof c.help_types === 'string') {
      try { c.help_types = JSON.parse(c.help_types); } catch (e) { c.help_types = []; }
    }

    // فحص إذا المتبرع الحالي قدم تعهداً لهذه الحالة
    const [myPledge] = await db.execute(
      'SELECT id, status FROM donations WHERE donor_id = ? AND request_id = ? LIMIT 1',
      [req.user.id, req.params.id]
    );

    res.json({ success: true, case: c, myPledge: myPledge[0] || null });
  } catch (err) {
    console.error('Get case error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// POST /api/donors/pledge/:requestId - تعهد بالمساعدة
router.post('/pledge/:requestId', verifyToken, requireRole('donor'), async (req, res) => {
  try {
    const db = getPool();
    const requestId = req.params.requestId;

    const [requests] = await db.execute(
      `SELECT id, user_id, status FROM family_requests WHERE id = ? AND status IN ('approved','pledged')`,
      [requestId]
    );

    if (requests.length === 0) {
      return res.status(404).json({ success: false, message: 'الحالة غير موجودة أو غير متاحة للتبرع' });
    }

    // فحص إذا المتبرع تعهد مسبقاً
    const [existing] = await db.execute(
      'SELECT id FROM donations WHERE donor_id = ? AND request_id = ? AND status != ?',
      [req.user.id, requestId, 'cancelled']
    );

    if (existing.length > 0) {
      return res.status(409).json({ success: false, message: 'لديك تعهد نشط لهذه الحالة بالفعل' });
    }

    const { notes } = req.body;

    await db.execute(
      'INSERT INTO donations (donor_id, request_id, notes) VALUES (?, ?, ?)',
      [req.user.id, requestId, notes || null]
    );

    // تحديث حالة الطلب إلى "تم التعهد"
    await db.execute(
      `UPDATE family_requests SET status = 'pledged' WHERE id = ?`,
      [requestId]
    );

    // إشعار لصاحب الطلب
    const donorName = req.user.donor_type === 'charity' ? req.user.name : 'متبرع كريم';
    await db.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
      [
        requests[0].user_id,
        'تعهد متبرع بمساعدتك!',
        `تعهد ${donorName} بتقديم المساعدة لطلبك. ستتواصل معك الإدارة لترتيب التفاصيل.`,
        'new_pledge'
      ]
    );

    res.json({ success: true, message: 'تم تسجيل تعهدك بالمساعدة بنجاح. ستتواصل معك الإدارة لترتيب التفاصيل.' });
  } catch (err) {
    console.error('Pledge error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// GET /api/donors/my-donations - سجل تبرعاتي
router.get('/my-donations', verifyToken, requireRole('donor'), async (req, res) => {
  try {
    const db = getPool();
    const [donations] = await db.execute(`
      SELECT
        d.id, d.status, d.pledge_date, d.completion_date, d.notes,
        r.id as request_id, r.family_size, r.help_types, r.priority_score,
        r.status as request_status, u.city
      FROM donations d
      JOIN family_requests r ON d.request_id = r.id
      JOIN users u ON r.user_id = u.id
      WHERE d.donor_id = ?
      ORDER BY d.pledge_date DESC
    `, [req.user.id]);

    for (let d of donations) {
      if (d.help_types && typeof d.help_types === 'string') {
        try { d.help_types = JSON.parse(d.help_types); } catch (e) { d.help_types = []; }
      }
    }

    res.json({ success: true, donations });
  } catch (err) {
    console.error('Get donations error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// GET /api/donors/stats
router.get('/stats', verifyToken, requireRole('donor'), async (req, res) => {
  try {
    const db = getPool();
    const [stats] = await db.execute(`
      SELECT
        COUNT(*) as total_donations,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
        SUM(CASE WHEN status = 'pledged' THEN 1 ELSE 0 END) as pledged,
        SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as in_progress
      FROM donations WHERE donor_id = ?
    `, [req.user.id]);
    res.json({ success: true, stats: stats[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

module.exports = router;
