const express = require('express');
const { getPool, calculatePriorityScore } = require('../database');
const { verifyToken } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');

const router = express.Router();

// GET /api/admin/stats
router.get('/stats', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const db = getPool();
    const [[families]] = await db.execute('SELECT COUNT(*) as count FROM users WHERE role = "family"');
    const [[donors]] = await db.execute('SELECT COUNT(*) as count FROM users WHERE role = "donor"');
    const [[requests]] = await db.execute('SELECT COUNT(*) as count FROM family_requests');
    const [[pending]] = await db.execute(`SELECT COUNT(*) as count FROM family_requests WHERE status = 'pending'`);
    const [[approved]] = await db.execute(`SELECT COUNT(*) as count FROM family_requests WHERE status = 'approved'`);
    const [[completed]] = await db.execute(`SELECT COUNT(*) as count FROM family_requests WHERE status = 'completed'`);
    const [[pledged]] = await db.execute(`SELECT COUNT(*) as count FROM family_requests WHERE status = 'pledged'`);
    const [[totalDonations]] = await db.execute('SELECT COUNT(*) as count FROM donations');
    const [[completedDonations]] = await db.execute(`SELECT COUNT(*) as count FROM donations WHERE status = 'completed'`);

    res.json({
      success: true,
      stats: {
        families: families.count,
        donors: donors.count,
        requests: requests.count,
        pending: pending.count,
        approved: approved.count,
        pledged: pledged.count,
        completed: completed.count,
        totalDonations: totalDonations.count,
        completedDonations: completedDonations.count
      }
    });
  } catch (err) {
    console.error('Admin stats error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// GET /api/admin/requests
router.get('/requests', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const db = getPool();
    const { status, city, help_type, sort = 'priority', page = 1, limit = 15 } = req.query;

    let conditions = [];
    let params = [];

    if (status) {
      conditions.push('r.status = ?');
      params.push(status);
    }

    if (city) {
      conditions.push('u.city = ?');
      params.push(city);
    }

    if (help_type) {
      conditions.push('JSON_CONTAINS(r.help_types, JSON_QUOTE(?))');
      params.push(help_type);
    }

    const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    let orderClause = 'ORDER BY r.priority_score DESC, r.created_at ASC';
    if (sort === 'date_asc') orderClause = 'ORDER BY r.created_at ASC';
    if (sort === 'date_desc') orderClause = 'ORDER BY r.created_at DESC';
    if (sort === 'priority') orderClause = 'ORDER BY r.priority_score DESC, r.created_at ASC';

    const limitNum = Math.min(Math.max(parseInt(limit) || 15, 1), 100);
    const offsetNum = (Math.max(parseInt(page) || 1, 1) - 1) * limitNum;

    const [requests] = await db.execute(`
      SELECT
        r.*,
        u.name as family_name, u.phone as family_phone, u.city,
        (SELECT COUNT(*) FROM documents WHERE request_id = r.id) as doc_count,
        (SELECT COUNT(*) FROM donations WHERE request_id = r.id AND status != 'cancelled') as donation_count
      FROM family_requests r
      JOIN users u ON r.user_id = u.id
      ${whereClause}
      ${orderClause}
      LIMIT ${limitNum} OFFSET ${offsetNum}
    `, params);

    const [countResult] = await db.execute(
      `SELECT COUNT(*) as total FROM family_requests r JOIN users u ON r.user_id = u.id ${whereClause}`,
      params
    );

    for (let r of requests) {
      if (r.help_types && typeof r.help_types === 'string') {
        try { r.help_types = JSON.parse(r.help_types); } catch (e) { r.help_types = []; }
      }
    }

    res.json({
      success: true,
      requests,
      pagination: {
        total: countResult[0].total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(countResult[0].total / parseInt(limit))
      }
    });
  } catch (err) {
    console.error('Admin get requests error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// GET /api/admin/request/:id
router.get('/request/:id', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const db = getPool();
    const [requests] = await db.execute(`
      SELECT r.*, u.name as family_name, u.phone as family_phone, u.email as family_email, u.city
      FROM family_requests r JOIN users u ON r.user_id = u.id WHERE r.id = ?
    `, [req.params.id]);

    if (requests.length === 0) {
      return res.status(404).json({ success: false, message: 'الطلب غير موجود' });
    }

    const request = requests[0];
    if (request.help_types && typeof request.help_types === 'string') {
      try { request.help_types = JSON.parse(request.help_types); } catch (e) { request.help_types = []; }
    }

    const [documents] = await db.execute(
      'SELECT * FROM documents WHERE request_id = ?',
      [request.id]
    );

    const [donations] = await db.execute(`
      SELECT d.*, u.name as donor_name, u.phone as donor_phone, u.email as donor_email, u.donor_type
      FROM donations d JOIN users u ON d.donor_id = u.id WHERE d.request_id = ?
    `, [request.id]);

    res.json({ success: true, request, documents, donations });
  } catch (err) {
    console.error('Admin get request error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// PUT /api/admin/request/:id/status
router.put('/request/:id/status', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { status, admin_notes, rejection_reason } = req.body;
    const validStatuses = ['pending', 'needs_docs', 'approved', 'rejected', 'pledged', 'completed'];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'الحالة غير صالحة' });
    }

    if (status === 'rejected' && !rejection_reason) {
      return res.status(400).json({ success: false, message: 'يجب ذكر سبب الرفض' });
    }

    const db = getPool();
    const [requests] = await db.execute('SELECT * FROM family_requests WHERE id = ?', [req.params.id]);
    if (requests.length === 0) {
      return res.status(404).json({ success: false, message: 'الطلب غير موجود' });
    }

    await db.execute(
      'UPDATE family_requests SET status = ?, admin_notes = ?, rejection_reason = ? WHERE id = ?',
      [status, admin_notes || null, rejection_reason || null, req.params.id]
    );

    const statusMessages = {
      approved: { title: 'تم اعتماد طلبك', msg: 'تمت مراجعة طلبك واعتماده. سيتواصل معك المتبرعون قريباً.' },
      rejected: { title: 'لم يتم قبول طلبك', msg: `للأسف لم يتم قبول طلبك. السبب: ${rejection_reason || ''}` },
      needs_docs: { title: 'مطلوب مستندات إضافية', msg: admin_notes || 'يرجى رفع مستندات إضافية لإكمال مراجعة طلبك.' },
      completed: { title: 'تمت المساعدة!', msg: 'تم إكمال المساعدة المقدمة لك. شكراً لمنصة سَنَد وللمتبرعين الكرام.' },
      pledged: { title: 'تعهد متبرع بمساعدتك', msg: 'قام متبرع بالتعهد بمساعدتك. ستتواصل معك الإدارة قريباً.' }
    };

    if (statusMessages[status]) {
      await db.execute(
        'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
        [requests[0].user_id, statusMessages[status].title, statusMessages[status].msg, 'status_change']
      );
    }

    res.json({ success: true, message: 'تم تحديث حالة الطلب بنجاح' });
  } catch (err) {
    console.error('Admin update status error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// PUT /api/admin/request/:id/priority
router.put('/request/:id/priority', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { priority_score } = req.body;
    const score = parseInt(priority_score);

    if (isNaN(score) || score < 0 || score > 200) {
      return res.status(400).json({ success: false, message: 'نقاط الأولوية يجب أن تكون بين 0 و 200' });
    }

    const db = getPool();
    await db.execute('UPDATE family_requests SET priority_score = ? WHERE id = ?', [score, req.params.id]);
    res.json({ success: true, message: 'تم تحديث نقاط الأولوية' });
  } catch (err) {
    console.error('Update priority error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// GET /api/admin/donations
router.get('/donations', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const db = getPool();
    const { status, page = 1, limit = 15 } = req.query;

    let whereClause = '';
    let params = [];

    if (status) {
      whereClause = 'WHERE d.status = ?';
      params.push(status);
    }

    const limitNum = Math.min(Math.max(parseInt(limit) || 15, 1), 100);
    const offsetNum = (Math.max(parseInt(page) || 1, 1) - 1) * limitNum;

    const [donations] = await db.execute(`
      SELECT d.*,
        ud.name as donor_name, ud.phone as donor_phone, ud.donor_type,
        uf.name as family_name, uf.city,
        r.family_size, r.help_types, r.priority_score
      FROM donations d
      JOIN users ud ON d.donor_id = ud.id
      JOIN family_requests r ON d.request_id = r.id
      JOIN users uf ON r.user_id = uf.id
      ${whereClause}
      ORDER BY d.pledge_date DESC
      LIMIT ${limitNum} OFFSET ${offsetNum}
    `, params);

    for (let d of donations) {
      if (d.help_types && typeof d.help_types === 'string') {
        try { d.help_types = JSON.parse(d.help_types); } catch (e) { d.help_types = []; }
      }
    }

    res.json({ success: true, donations });
  } catch (err) {
    console.error('Admin get donations error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// PUT /api/admin/donation/:id/status
router.put('/donation/:id/status', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { status, notes } = req.body;
    const validStatuses = ['pledged', 'in_progress', 'completed', 'cancelled'];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'الحالة غير صالحة' });
    }

    const db = getPool();
    const completionDate = status === 'completed' ? new Date() : null;

    await db.execute(
      'UPDATE donations SET status = ?, completion_date = ?, notes = ? WHERE id = ?',
      [status, completionDate, notes || null, req.params.id]
    );

    if (status === 'completed') {
      const [donations] = await db.execute('SELECT request_id FROM donations WHERE id = ?', [req.params.id]);
      if (donations.length > 0) {
        await db.execute(
          `UPDATE family_requests SET status = 'completed' WHERE id = ?`,
          [donations[0].request_id]
        );
        const [req2] = await db.execute('SELECT user_id FROM family_requests WHERE id = ?', [donations[0].request_id]);
        if (req2.length > 0) {
          await db.execute(
            'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
            [req2[0].user_id, 'تمت المساعدة!', 'الحمد لله، تم إكمال المساعدة المقدمة لك بنجاح. نسأل الله أن ييسر أموركم.', 'status_change']
          );
        }
      }
    }

    res.json({ success: true, message: 'تم تحديث حالة التبرع' });
  } catch (err) {
    console.error('Update donation status error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// GET /api/admin/users
router.get('/users', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const db = getPool();
    const { role, status, search, page = 1, limit = 20 } = req.query;

    let conditions = [];
    let params = [];

    if (role) { conditions.push('role = ?'); params.push(role); }
    if (status) { conditions.push('status = ?'); params.push(status); }
    if (search) {
      conditions.push('(name LIKE ? OR phone LIKE ? OR email LIKE ?)');
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';
    const limitNum = Math.min(Math.max(parseInt(limit) || 20, 1), 100);
    const offsetNum = (Math.max(parseInt(page) || 1, 1) - 1) * limitNum;

    const [users] = await db.execute(
      `SELECT id, name, phone, email, role, city, donor_type, license_number, status, created_at
       FROM users ${whereClause} ORDER BY created_at DESC LIMIT ${limitNum} OFFSET ${offsetNum}`,
      params
    );

    const [countResult] = await db.execute(`SELECT COUNT(*) as total FROM users ${whereClause}`, params);

    res.json({ success: true, users, pagination: { total: countResult[0].total } });
  } catch (err) {
    console.error('Admin get users error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

// PUT /api/admin/user/:id/status
router.put('/user/:id/status', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { status } = req.body;
    if (!['active', 'banned'].includes(status)) {
      return res.status(400).json({ success: false, message: 'الحالة غير صالحة' });
    }

    if (parseInt(req.params.id) === req.user.id) {
      return res.status(400).json({ success: false, message: 'لا يمكنك تعديل حالة حسابك الخاص' });
    }

    const db = getPool();
    await db.execute('UPDATE users SET status = ? WHERE id = ?', [status, req.params.id]);
    res.json({ success: true, message: status === 'banned' ? 'تم حظر المستخدم' : 'تم رفع الحظر عن المستخدم' });
  } catch (err) {
    console.error('Update user status error:', err);
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

module.exports = router;
