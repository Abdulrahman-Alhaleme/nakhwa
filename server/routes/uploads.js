const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { getPool } = require('../database');
const { verifyToken } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');

const router = express.Router();

const uploadsDir = path.join(__dirname, '../../public/uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});

const fileFilter = (req, file, cb) => {
  const allowed = /jpeg|jpg|png|gif|pdf|doc|docx/;
  const ext = allowed.test(path.extname(file.originalname).toLowerCase());
  const mime = allowed.test(file.mimetype) || file.mimetype === 'application/msword' ||
    file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    file.mimetype === 'application/pdf';

  if (ext && mime) {
    cb(null, true);
  } else {
    cb(new Error('نوع الملف غير مسموح. يُسمح فقط بـ: صور (JPG, PNG, GIF) وملفات (PDF, DOC, DOCX)'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024, files: 5 }
});

// POST /api/uploads/documents
router.post('/documents', verifyToken, requireRole('family'), (req, res) => {
  upload.array('documents', 5)(req, res, async (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ success: false, message: 'حجم الملف كبير جداً. الحد الأقصى 5 ميجابايت' });
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({ success: false, message: 'لا يمكن رفع أكثر من 5 ملفات في المرة الواحدة' });
      }
      return res.status(400).json({ success: false, message: err.message });
    }
    if (err) {
      return res.status(400).json({ success: false, message: err.message });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, message: 'لم يتم اختيار أي ملف' });
    }

    const { request_id } = req.body;
    if (!request_id) {
      // حذف الملفات المرفوعة إذا لم يكن هناك request_id
      req.files.forEach(f => fs.unlink(f.path, () => {}));
      return res.status(400).json({ success: false, message: 'معرف الطلب مطلوب' });
    }

    try {
      const db = getPool();

      // تحقق أن الطلب يخص المستخدم الحالي
      const [requests] = await db.execute(
        'SELECT id FROM family_requests WHERE id = ? AND user_id = ?',
        [request_id, req.user.id]
      );

      if (requests.length === 0) {
        req.files.forEach(f => fs.unlink(f.path, () => {}));
        return res.status(403).json({ success: false, message: 'الطلب غير موجود أو غير مصرح لك' });
      }

      const insertedFiles = [];
      for (const file of req.files) {
        const [result] = await db.execute(
          'INSERT INTO documents (request_id, user_id, original_name, file_name, file_path, file_type, file_size) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [request_id, req.user.id, file.originalname, file.filename, `/uploads/${file.filename}`, file.mimetype, file.size]
        );
        insertedFiles.push({
          id: result.insertId,
          original_name: file.originalname,
          file_name: file.filename,
          file_path: `/uploads/${file.filename}`,
          file_size: file.size
        });
      }

      res.json({
        success: true,
        message: `تم رفع ${req.files.length} ملف بنجاح`,
        files: insertedFiles
      });
    } catch (dbErr) {
      req.files.forEach(f => fs.unlink(f.path, () => {}));
      console.error('Upload DB error:', dbErr);
      res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
    }
  });
});

// GET /api/uploads/documents/:requestId - للإدارة فقط
router.get('/documents/:requestId', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const db = getPool();
    const [docs] = await db.execute(
      'SELECT * FROM documents WHERE request_id = ? ORDER BY uploaded_at DESC',
      [req.params.requestId]
    );
    res.json({ success: true, documents: docs });
  } catch (err) {
    res.status(500).json({ success: false, message: 'حدث خطأ في الخادم' });
  }
});

module.exports = router;
