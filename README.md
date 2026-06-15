# 🤝 سَنَد (Sanad) — منصة الدعم الإنساني

منصة ويب كاملة تربط الأسر الفقيرة المحتاجة للدعم مع الجمعيات الخيرية والمتبرعين الأفراد.

---

## 🚀 تشغيل المشروع

### المتطلبات
- Node.js 16+
- MySQL 8+ (يجب أن يكون شغّالاً)

### خطوات التشغيل

```bash
# 1. تثبيت الحزم
npm install

# 2. إعداد ملف البيئة (الإعدادات الافتراضية تعمل مع MySQL محلي بكلمة مرور فارغة)
# عدّل .env حسب إعدادات MySQL عندك

# 3. تشغيل السيرفر
npm start

# أو بوضع التطوير (مع إعادة التشغيل التلقائي)
npm run dev
```

عند التشغيل الأول، يتم **تلقائياً**:
- ✅ إنشاء قاعدة البيانات `sanad_db`
- ✅ إنشاء جميع الجداول
- ✅ إدخال البيانات التجريبية

الخادم يعمل على: **http://localhost:3000**

---

## 🔑 بيانات الدخول التجريبية

| الدور | البريد الإلكتروني | كلمة المرور |
|-------|------------------|-------------|
| 🔑 مشرف (Admin) | admin@sanad.com | admin123 |
| 👨‍👩‍👧 أسرة (Family) | family1@test.com | family123 |
| 👨‍👩‍👧 أسرة 2 | family2@test.com | family123 |
| 💚 متبرع فردي | donor1@test.com | donor123 |
| 🏛️ جمعية خيرية | charity@test.com | charity123 |

---

## 📁 هيكل المشروع

```
sanad/
├── server/
│   ├── index.js              # Express server + middleware
│   ├── database.js           # MySQL connection + schema + seed
│   ├── routes/
│   │   ├── auth.js           # تسجيل + دخول + JWT
│   │   ├── families.js       # CRUD طلبات الأسر
│   │   ├── donors.js         # عمليات المتبرعين
│   │   ├── admin.js          # لوحة الإدارة
│   │   └── uploads.js        # رفع الملفات
│   └── middleware/
│       ├── auth.js           # التحقق من JWT
│       └── roles.js          # صلاحيات الأدوار
├── public/
│   ├── index.html            # الصفحة الرئيسية
│   ├── login.html
│   ├── register.html
│   ├── family-dashboard.html
│   ├── donor-dashboard.html
│   ├── admin-dashboard.html
│   ├── css/style.css
│   ├── js/
│   │   ├── app.js            # مشترك (API, utils, helpers)
│   │   ├── auth.js           # تسجيل/دخول
│   │   ├── family.js         # لوحة الأسرة
│   │   ├── donor.js          # لوحة المتبرع
│   │   └── admin.js          # لوحة الإدارة
│   └── uploads/              # ملفات مرفوعة
├── .env                      # إعدادات البيئة
├── .env.example
└── package.json
```

---

## 🗄️ إعداد قاعدة البيانات

عدّل ملف `.env`:

```env
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=كلمة_مرور_mysql
DB_NAME=sanad_db
DB_PORT=3306

JWT_SECRET=مفتاح_سري_قوي
JWT_EXPIRES_IN=24h

PORT=3000
```

---

## 🎯 المميزات

### للأسر المحتاجة
- تسجيل حساب برقم الهاتف
- تعبئة نموذج طلب مساعدة مفصل
- رفع مستندات إثبات (هوية، فواتير، تقارير)
- متابعة حالة الطلب في الوقت الفعلي
- إشعارات عند كل تغيير في الحالة

### للمتبرعين والجمعيات
- تصفح الحالات المعتمدة فقط
- فلترة حسب نوع المساعدة والمدينة والأولوية
- التعهد بالمساعدة بضغطة زر
- سجل كامل بجميع التبرعات

### للإدارة
- لوحة إحصاءات شاملة
- مراجعة الطلبات والمستندات
- نظام نقاط أولوية تلقائي + تعديل يدوي
- اعتماد/رفض الطلبات مع إرسال إشعارات
- تتبع حالة التبرعات حتى الإكمال
- إدارة المستخدمين (حظر/رفع حظر)

---

## 🔒 نظام الأولويات

| الشرط | النقاط |
|-------|--------|
| دخل أقل من 200 دينار | +30 |
| عدد أفراد > 5 | +15 |
| وجود إعاقة أو مرض مزمن | +20 |
| سكن إيجار | +10 |
| لا يوجد معيل | +25 |
| أطفال > 3 | +5 |
| وجود مسنين | +5 |

---

## 🛡️ الأمان

- تشفير كلمات المرور بـ bcrypt
- JWT tokens مع صلاحية 24 ساعة
- Rate limiting على جميع الـ APIs
- Prepared statements للحماية من SQL Injection
- التحقق من نوع وحجم الملفات المرفوعة
- حماية خصوصية الأسرة (المتبرع لا يرى بيانات الأسرة الكاملة)

---

## 📡 API Endpoints الرئيسية

```
POST   /api/auth/register
POST   /api/auth/login
GET    /api/auth/me

POST   /api/families/request
GET    /api/families/my-requests
GET    /api/families/stats

GET    /api/donors/cases
POST   /api/donors/pledge/:id
GET    /api/donors/my-donations

GET    /api/admin/stats
GET    /api/admin/requests
PUT    /api/admin/request/:id/status
PUT    /api/admin/request/:id/priority
GET    /api/admin/donations
PUT    /api/admin/donation/:id/status
GET    /api/admin/users
PUT    /api/admin/user/:id/status

POST   /api/uploads/documents
GET    /api/public/stats
```
