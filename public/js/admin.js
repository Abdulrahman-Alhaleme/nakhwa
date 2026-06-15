let currentUser = null;
let currentSection = 'dashboard';
let requestsPage = 1;
let donationsPage = 1;
let usersPage = 1;
let selectedRequestId = null;

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = requireAuth('admin');
  if (!currentUser) return;

  document.getElementById('user-name').textContent = currentUser.name;

  initSidebar();
  await loadDashboardStats();
  initSidebarNav();
});

function initSidebarNav() {
  document.getElementById('nav-dashboard')?.addEventListener('click', () => { showSection('dashboard'); loadDashboardStats(); });
  document.getElementById('nav-requests')?.addEventListener('click', () => { showSection('requests'); loadRequests(); });
  document.getElementById('nav-donations')?.addEventListener('click', () => { showSection('donations'); loadDonations(); });
  document.getElementById('nav-users')?.addEventListener('click', () => { showSection('users'); loadUsers(); });
  document.getElementById('nav-notifications')?.addEventListener('click', () => { showSection('notifications'); loadNotifications(); });
  document.getElementById('nav-logout')?.addEventListener('click', logout);
}

function showSection(name) {
  document.querySelectorAll('.dash-section').forEach(s => s.style.display = 'none');
  const sec = document.getElementById(`section-${name}`);
  if (sec) sec.style.display = 'block';
  document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
  document.getElementById(`nav-${name}`)?.classList.add('active');
  currentSection = name;

  if (window.innerWidth <= 768) {
    document.querySelector('.sidebar')?.classList.remove('open');
    document.querySelector('.mobile-menu-overlay')?.classList.remove('active');
  }
}

async function loadDashboardStats() {
  const res = await apiRequest('/admin/stats');
  if (!res || !res.ok) return;
  const s = res.data.stats;

  document.getElementById('stat-families').textContent = s.families || 0;
  document.getElementById('stat-donors').textContent = s.donors || 0;
  document.getElementById('stat-pending').textContent = s.pending || 0;
  document.getElementById('stat-approved').textContent = s.approved || 0;
  document.getElementById('stat-pledged').textContent = s.pledged || 0;
  document.getElementById('stat-completed').textContent = s.completed || 0;
  document.getElementById('stat-total-donations').textContent = s.totalDonations || 0;
  document.getElementById('stat-completed-donations').textContent = s.completedDonations || 0;
}

// ===== REQUESTS =====
async function loadRequests(page = 1) {
  requestsPage = page;
  const container = document.getElementById('requests-table-body');
  const paginationEl = document.getElementById('requests-pagination');
  if (!container) return;

  container.innerHTML = '<tr><td colspan="8" class="text-center" style="padding:40px"><div class="spinner"></div></td></tr>';

  const status = document.getElementById('req-filter-status')?.value || '';
  const sort = document.getElementById('req-filter-sort')?.value || 'priority';
  const params = new URLSearchParams({ page, limit: 12, sort });
  if (status) params.append('status', status);

  const res = await apiRequest(`/admin/requests?${params}`);
  if (!res || !res.ok) {
    container.innerHTML = '<tr><td colspan="8" class="text-center" style="color:var(--danger)">تعذر تحميل البيانات</td></tr>';
    return;
  }

  const { requests, pagination } = res.data;

  if (requests.length === 0) {
    container.innerHTML = '<tr><td colspan="8"><div class="empty-state"><i class="fas fa-inbox"></i><h3>لا توجد طلبات</h3></div></td></tr>';
    document.getElementById('requests-pagination').innerHTML = '';
    return;
  }

  container.innerHTML = requests.map(r => `
    <tr>
      <td><strong>#${r.id}</strong></td>
      <td>
        <div style="font-weight:600">${r.family_name}</div>
        <div style="font-size:0.8rem;color:var(--gray-500)">${r.family_phone}</div>
        <div style="font-size:0.8rem;color:var(--gray-500)">${r.city || ''}</div>
      </td>
      <td>${r.family_size} (${r.children_count} أطفال)</td>
      <td>${renderHelpTypes(r.help_types)}</td>
      <td>${renderStatus(r.status)}</td>
      <td>${renderPriority(r.priority_score)}</td>
      <td>${r.doc_count} <span class="text-muted" style="font-size:0.8rem">ملف</span></td>
      <td>
        <div class="table-actions">
          <button class="btn btn-primary btn-sm" onclick="openRequestDetail(${r.id})">
            <i class="fas fa-eye"></i> عرض
          </button>
        </div>
      </td>
    </tr>
  `).join('');

  renderPagination(paginationEl, pagination, 'loadRequests');
}

async function openRequestDetail(id) {
  selectedRequestId = id;
  openModal('request-detail-modal');

  const body = document.getElementById('request-detail-body');
  body.innerHTML = '<div class="loading-state"><div class="spinner"></div></div>';

  const res = await apiRequest(`/admin/request/${id}`);
  if (!res || !res.ok) {
    body.innerHTML = '<div class="empty-state"><i class="fas fa-exclamation-circle"></i><h3>تعذر التحميل</h3></div>';
    return;
  }

  const { request: r, documents, donations } = res.data;
  if (r.help_types && typeof r.help_types === 'string') {
    try { r.help_types = JSON.parse(r.help_types); } catch (e) { r.help_types = []; }
  }

  body.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px">
      <div>
        <h4 style="color:var(--primary);margin-bottom:12px"><i class="fas fa-user"></i> بيانات الأسرة</h4>
        <table style="width:100%;font-size:0.9rem">
          <tr><td style="padding:6px 0;color:var(--gray-500)">الاسم</td><td style="font-weight:600">${r.family_name}</td></tr>
          <tr><td style="padding:6px 0;color:var(--gray-500)">الهاتف</td><td>${r.family_phone}</td></tr>
          <tr><td style="padding:6px 0;color:var(--gray-500)">البريد</td><td>${r.family_email || '—'}</td></tr>
          <tr><td style="padding:6px 0;color:var(--gray-500)">المدينة</td><td>${r.city || '—'}</td></tr>
        </table>
      </div>
      <div>
        <h4 style="color:var(--primary);margin-bottom:12px"><i class="fas fa-home"></i> بيانات الأسرة</h4>
        <table style="width:100%;font-size:0.9rem">
          <tr><td style="padding:6px 0;color:var(--gray-500)">عدد الأفراد</td><td>${r.family_size}</td></tr>
          <tr><td style="padding:6px 0;color:var(--gray-500)">الأطفال</td><td>${r.children_count}</td></tr>
          <tr><td style="padding:6px 0;color:var(--gray-500)">السكن</td><td>${r.housing_type === 'rented' ? `إيجار (${r.rent_amount || 0} د.أ)` : 'ملك'}</td></tr>
          <tr><td style="padding:6px 0;color:var(--gray-500)">الدخل</td><td>${r.monthly_income || 0} د.أ/شهر</td></tr>
          <tr><td style="padding:6px 0;color:var(--gray-500)">إعاقة</td><td>${r.has_disability ? '✅ نعم' : '❌ لا'}</td></tr>
          <tr><td style="padding:6px 0;color:var(--gray-500)">مرض مزمن</td><td>${r.has_chronic_illness ? '✅ نعم' : '❌ لا'}</td></tr>
          <tr><td style="padding:6px 0;color:var(--gray-500)">معيل</td><td>${r.has_breadwinner ? '✅ نعم' : '❌ لا'}</td></tr>
        </table>
      </div>
    </div>

    <div style="margin-bottom:20px">
      <h4 style="color:var(--primary);margin-bottom:8px"><i class="fas fa-hand-holding-heart"></i> نوع المساعدة</h4>
      <div style="display:flex;flex-wrap:wrap;gap:8px">${renderHelpTypes(r.help_types)}</div>
    </div>

    <div style="margin-bottom:20px">
      <h4 style="color:var(--primary);margin-bottom:8px"><i class="fas fa-align-right"></i> وصف الحالة</h4>
      <div style="background:var(--gray-50);padding:14px;border-radius:var(--radius-sm);font-size:0.92rem;line-height:2;color:var(--gray-700)">${r.description}</div>
    </div>

    <div style="display:flex;align-items:center;gap:16px;background:var(--accent-xlight);padding:14px;border-radius:var(--radius-sm);margin-bottom:20px;flex-wrap:wrap">
      <span style="font-weight:600">${renderStatus(r.status)}</span>
      <span>${renderPriority(r.priority_score)}</span>
      <div style="margin-right:auto;display:flex;gap:8px;align-items:center">
        <label style="font-size:0.85rem;font-weight:600">تعديل الأولوية:</label>
        <input type="number" id="new-priority-score" value="${r.priority_score}" min="0" max="200" style="width:80px;padding:6px 10px;border:2px solid var(--gray-300);border-radius:6px;font-family:Cairo,sans-serif">
        <button class="btn btn-secondary btn-sm" onclick="updatePriority(${r.id})">حفظ</button>
      </div>
    </div>

    ${documents.length > 0 ? `
      <div style="margin-bottom:20px">
        <h4 style="color:var(--primary);margin-bottom:8px"><i class="fas fa-paperclip"></i> المستندات المرفقة (${documents.length})</h4>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${documents.map(d => `
            <div class="uploaded-file">
              <i class="fas ${d.file_type?.includes('image') ? 'fa-image' : 'fa-file-pdf'} text-primary"></i>
              <span class="file-name">${d.original_name}</span>
              <span class="file-size">${formatFileSize(d.file_size)}</span>
              <a href="${d.file_path}" target="_blank" class="btn btn-secondary btn-sm"><i class="fas fa-eye"></i> عرض</a>
            </div>
          `).join('')}
        </div>
      </div>
    ` : '<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i> لم يتم رفع مستندات بعد</div>'}

    ${donations.length > 0 ? `
      <div style="margin-bottom:20px">
        <h4 style="color:var(--primary);margin-bottom:8px"><i class="fas fa-handshake"></i> التعهدات</h4>
        ${donations.map(d => `
          <div style="background:var(--white);border:1px solid var(--gray-200);border-radius:var(--radius-sm);padding:12px;margin-bottom:8px;font-size:0.88rem">
            <strong>${d.donor_name}</strong> (${d.donor_type === 'charity' ? 'جمعية خيرية' : 'فرد'})
            — ${d.donor_phone} — <span class="status-badge ${d.status === 'completed' ? 'status-completed' : 'status-pledged'}">${d.status}</span>
            — تاريخ: ${formatDate(d.pledge_date)}
          </div>
        `).join('')}
      </div>
    ` : ''}

    <div style="background:var(--gray-50);padding:16px;border-radius:var(--radius-sm)">
      <h4 style="color:var(--primary);margin-bottom:14px"><i class="fas fa-edit"></i> تحديث الحالة</h4>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px">
        <div>
          <label style="display:block;font-size:0.85rem;font-weight:600;margin-bottom:6px">الحالة الجديدة</label>
          <select id="new-status" class="form-control">
            <option value="">— اختر الحالة —</option>
            <option value="approved" ${r.status === 'approved' ? 'selected' : ''}>✅ معتمد</option>
            <option value="rejected" ${r.status === 'rejected' ? 'selected' : ''}>❌ مرفوض</option>
            <option value="needs_docs" ${r.status === 'needs_docs' ? 'selected' : ''}>📄 مطلوب مستندات</option>
            <option value="pledged" ${r.status === 'pledged' ? 'selected' : ''}>🤝 تم التعهد</option>
            <option value="completed" ${r.status === 'completed' ? 'selected' : ''}>🎉 مكتمل</option>
          </select>
        </div>
        <div id="rejection-reason-group" style="display:${r.status === 'rejected' ? 'block' : 'none'}">
          <label style="display:block;font-size:0.85rem;font-weight:600;margin-bottom:6px">سبب الرفض <span style="color:var(--danger)">*</span></label>
          <input type="text" id="rejection-reason" class="form-control" placeholder="اكتب سبب الرفض..." value="${r.rejection_reason || ''}">
        </div>
      </div>
      <div style="margin-bottom:14px">
        <label style="display:block;font-size:0.85rem;font-weight:600;margin-bottom:6px">ملاحظات للأسرة (اختياري)</label>
        <textarea id="admin-notes" class="form-control" rows="3" placeholder="ملاحظات يراها صاحب الطلب...">${r.admin_notes || ''}</textarea>
      </div>
      <button class="btn btn-primary" onclick="updateRequestStatus(${r.id})">
        <i class="fas fa-save"></i> حفظ التغييرات
      </button>
    </div>
  `;

  document.getElementById('new-status').addEventListener('change', function () {
    document.getElementById('rejection-reason-group').style.display = this.value === 'rejected' ? 'block' : 'none';
  });
}

async function updateRequestStatus(id) {
  const status = document.getElementById('new-status').value;
  const admin_notes = document.getElementById('admin-notes').value.trim();
  const rejection_reason = document.getElementById('rejection-reason')?.value.trim();

  if (!status) { showAlert('يرجى اختيار الحالة', 'warning'); return; }

  const res = await apiRequest(`/admin/request/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status, admin_notes, rejection_reason })
  });

  if (!res || !res.ok) {
    showAlert(res?.data?.message || 'حدث خطأ', 'error');
    return;
  }

  showAlert(res.data.message, 'success');
  closeModal('request-detail-modal');
  loadRequests(requestsPage);
  loadDashboardStats();
}

async function updatePriority(id) {
  const score = parseInt(document.getElementById('new-priority-score').value);
  if (isNaN(score)) { showAlert('أدخل رقماً صحيحاً', 'warning'); return; }

  const res = await apiRequest(`/admin/request/${id}/priority`, {
    method: 'PUT',
    body: JSON.stringify({ priority_score: score })
  });

  if (!res || !res.ok) { showAlert(res?.data?.message || 'حدث خطأ', 'error'); return; }
  showAlert('تم تحديث نقاط الأولوية', 'success');
}

// ===== DONATIONS =====
async function loadDonations(page = 1) {
  donationsPage = page;
  const container = document.getElementById('donations-table-body');
  if (!container) return;

  container.innerHTML = '<tr><td colspan="7" class="text-center" style="padding:40px"><div class="spinner"></div></td></tr>';

  const status = document.getElementById('don-filter-status')?.value || '';
  const params = new URLSearchParams({ page, limit: 15 });
  if (status) params.append('status', status);

  const res = await apiRequest(`/admin/donations?${params}`);
  if (!res || !res.ok) {
    container.innerHTML = '<tr><td colspan="7" class="text-center" style="color:var(--danger)">تعذر التحميل</td></tr>';
    return;
  }

  const donations = res.data.donations;
  if (donations.length === 0) {
    container.innerHTML = '<tr><td colspan="7"><div class="empty-state"><i class="fas fa-handshake"></i><h3>لا توجد تبرعات</h3></div></td></tr>';
    return;
  }

  const donStatus = {
    pledged: { label: 'متعهد', cls: 'status-pledged' },
    in_progress: { label: 'جارٍ', cls: 'status-needs_docs' },
    completed: { label: 'مكتمل', cls: 'status-completed' },
    cancelled: { label: 'ملغي', cls: 'status-rejected' }
  };

  container.innerHTML = donations.map(d => {
    const st = donStatus[d.status] || { label: d.status, cls: '' };
    return `
      <tr>
        <td><strong>#${d.id}</strong></td>
        <td><div style="font-weight:600">${d.donor_name}</div><div style="font-size:0.8rem;color:var(--gray-500)">${d.donor_type === 'charity' ? 'جمعية' : 'فرد'}</div></td>
        <td><div style="font-weight:600">${d.family_name}</div><div style="font-size:0.8rem;color:var(--gray-500)">${d.city || ''}</div></td>
        <td>${renderHelpTypes(d.help_types)}</td>
        <td><span class="status-badge ${st.cls}">${st.label}</span></td>
        <td>${formatDate(d.pledge_date)}</td>
        <td>
          <select onchange="updateDonationStatus(${d.id}, this.value)" class="form-control" style="width:auto;padding:6px 10px;font-size:0.85rem">
            <option value="">تحديث...</option>
            <option value="pledged">متعهد</option>
            <option value="in_progress">جارٍ</option>
            <option value="completed">مكتمل ✅</option>
            <option value="cancelled">ملغي</option>
          </select>
        </td>
      </tr>`;
  }).join('');
}

async function updateDonationStatus(id, status) {
  if (!status) return;
  const res = await apiRequest(`/admin/donation/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status })
  });
  if (!res || !res.ok) { showAlert(res?.data?.message || 'حدث خطأ', 'error'); return; }
  showAlert(res.data.message, 'success');
  loadDonations(donationsPage);
  loadDashboardStats();
}

// ===== USERS =====
async function loadUsers(page = 1) {
  usersPage = page;
  const container = document.getElementById('users-table-body');
  if (!container) return;

  container.innerHTML = '<tr><td colspan="7" class="text-center" style="padding:40px"><div class="spinner"></div></td></tr>';

  const role = document.getElementById('user-filter-role')?.value || '';
  const search = document.getElementById('user-search')?.value.trim() || '';
  const params = new URLSearchParams({ page, limit: 20 });
  if (role) params.append('role', role);
  if (search) params.append('search', search);

  const res = await apiRequest(`/admin/users?${params}`);
  if (!res || !res.ok) {
    container.innerHTML = '<tr><td colspan="7" class="text-center" style="color:var(--danger)">تعذر التحميل</td></tr>';
    return;
  }

  const users = res.data.users;
  if (users.length === 0) {
    container.innerHTML = '<tr><td colspan="7"><div class="empty-state"><i class="fas fa-users"></i><h3>لا يوجد مستخدمون</h3></div></td></tr>';
    return;
  }

  const roleLabels = { family: 'أسرة', donor: 'متبرع', admin: 'مشرف' };

  container.innerHTML = users.map(u => `
    <tr>
      <td><strong>#${u.id}</strong></td>
      <td><div style="font-weight:600">${u.name}</div></td>
      <td>${u.phone}</td>
      <td>${u.email || '—'}</td>
      <td>
        <span class="badge ${u.role === 'admin' ? 'badge-danger' : u.role === 'donor' ? 'badge-info' : 'badge-success'}">
          ${roleLabels[u.role] || u.role}
        </span>
        ${u.donor_type === 'charity' ? '<span class="badge badge-warning" style="margin-right:4px">جمعية</span>' : ''}
      </td>
      <td>
        <span class="badge ${u.status === 'active' ? 'badge-success' : 'badge-danger'}">
          ${u.status === 'active' ? 'نشط' : 'محظور'}
        </span>
      </td>
      <td>
        ${u.role !== 'admin' ? `
          <button class="btn btn-sm ${u.status === 'active' ? 'btn-danger' : 'btn-primary'}" onclick="toggleUserStatus(${u.id}, '${u.status === 'active' ? 'banned' : 'active'}')">
            ${u.status === 'active' ? '<i class="fas fa-ban"></i> حظر' : '<i class="fas fa-check"></i> رفع الحظر'}
          </button>
        ` : '<span class="text-muted">—</span>'}
      </td>
    </tr>
  `).join('');
}

async function toggleUserStatus(id, newStatus) {
  const confirmMsg = newStatus === 'banned' ? 'هل تريد حظر هذا المستخدم؟' : 'هل تريد رفع الحظر عن هذا المستخدم؟';
  if (!confirm(confirmMsg)) return;

  const res = await apiRequest(`/admin/user/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status: newStatus })
  });
  if (!res || !res.ok) { showAlert(res?.data?.message || 'حدث خطأ', 'error'); return; }
  showAlert(res.data.message, 'success');
  loadUsers(usersPage);
}

// Filter event listeners
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('req-filter-btn')?.addEventListener('click', () => loadRequests(1));
  document.getElementById('don-filter-btn')?.addEventListener('click', () => loadDonations(1));
  document.getElementById('user-filter-btn')?.addEventListener('click', () => loadUsers(1));

  document.getElementById('user-search')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') loadUsers(1);
  });
});
