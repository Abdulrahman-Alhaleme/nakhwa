let currentUser = null;
let currentPage = 1;
let currentFilters = {};
let selectedCaseId = null;

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = requireAuth('donor');
  if (!currentUser) return;

  document.getElementById('user-name').textContent = currentUser.name;
  const typeLabel = currentUser.donor_type === 'charity' ? 'جمعية خيرية' : 'متبرع فردي';
  document.getElementById('user-type').textContent = typeLabel;

  initSidebar();
  await loadStats();
  await loadCases();
  updateNotificationBadge();
  initSidebarNav();
  initFilters();
});

function initSidebarNav() {
  document.getElementById('nav-browse')?.addEventListener('click', () => showSection('browse'));
  document.getElementById('nav-donations')?.addEventListener('click', () => { showSection('donations'); loadMyDonations(); });
  document.getElementById('nav-notifications')?.addEventListener('click', () => { showSection('notifications'); loadNotifications(); });
  document.getElementById('nav-logout')?.addEventListener('click', logout);
}

function showSection(name) {
  document.querySelectorAll('.dash-section').forEach(s => s.style.display = 'none');
  document.getElementById(`section-${name}`).style.display = 'block';
  document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
  document.getElementById(`nav-${name}`)?.classList.add('active');

  if (window.innerWidth <= 768) {
    document.querySelector('.sidebar')?.classList.remove('open');
    document.querySelector('.mobile-menu-overlay')?.classList.remove('active');
  }
}

function initFilters() {
  const filterBtn = document.getElementById('filter-btn');
  const resetBtn = document.getElementById('reset-filters');

  filterBtn?.addEventListener('click', () => {
    currentFilters = {
      help_type: document.getElementById('filter-help-type')?.value || '',
      city: document.getElementById('filter-city')?.value.trim() || '',
      min_priority: document.getElementById('filter-priority')?.value || ''
    };
    Object.keys(currentFilters).forEach(k => { if (!currentFilters[k]) delete currentFilters[k]; });
    currentPage = 1;
    loadCases();
  });

  resetBtn?.addEventListener('click', () => {
    document.getElementById('filter-help-type').value = '';
    document.getElementById('filter-city').value = '';
    document.getElementById('filter-priority').value = '';
    currentFilters = {};
    currentPage = 1;
    loadCases();
  });
}

async function loadStats() {
  const res = await apiRequest('/donors/stats');
  if (!res || !res.ok) return;
  const s = res.data.stats;
  document.getElementById('stat-total').textContent = s.total_donations || 0;
  document.getElementById('stat-pledged').textContent = s.pledged || 0;
  document.getElementById('stat-in-progress').textContent = s.in_progress || 0;
  document.getElementById('stat-completed').textContent = s.completed || 0;
}

async function loadCases() {
  const container = document.getElementById('cases-grid');
  if (!container) return;

  container.innerHTML = '<div class="loading-state" style="grid-column:1/-1"><div class="spinner"></div><p>جارٍ تحميل الحالات...</p></div>';

  const params = new URLSearchParams({ page: currentPage, limit: 9, ...currentFilters });
  const res = await apiRequest(`/donors/cases?${params}`);

  if (!res || !res.ok) {
    container.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><i class="fas fa-exclamation-circle"></i><h3>تعذر تحميل الحالات</h3></div>';
    return;
  }

  const { cases, pagination } = res.data;

  if (cases.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <i class="fas fa-search"></i>
        <h3>لا توجد حالات تطابق البحث</h3>
        <p>جرب تغيير معايير الفلترة</p>
      </div>`;
    document.getElementById('pagination-container').innerHTML = '';
    return;
  }

  container.innerHTML = cases.map(c => renderCaseCard(c)).join('');

  renderPagination(
    document.getElementById('pagination-container'),
    pagination,
    'goToPage'
  );
}

function renderCaseCard(c) {
  const priorityClass = c.priority_score >= 70 ? 'priority-high' : c.priority_score >= 40 ? 'priority-medium' : 'priority-low';
  const isApproved = c.status === 'approved';

  return `
    <div class="case-card ${priorityClass}" style="cursor:pointer" onclick="openCaseDetail(${c.id})">
      <div class="d-flex justify-between align-center mb-3">
        <span class="text-muted" style="font-size:0.82rem"><i class="fas fa-map-marker-alt"></i> ${c.city || 'غير محدد'}</span>
        <div style="display:flex;gap:6px;align-items:center">
          ${renderStatus(c.status)}
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">
        ${renderHelpTypes(c.help_types)}
      </div>

      <p style="font-size:0.9rem;color:var(--gray-600);line-height:1.8;margin-bottom:16px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">
        ${c.description}
      </p>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:16px;font-size:0.85rem">
        <div style="display:flex;align-items:center;gap:6px;color:var(--gray-600)">
          <i class="fas fa-users text-primary"></i> ${c.family_size} أفراد
        </div>
        <div style="display:flex;align-items:center;gap:6px;color:var(--gray-600)">
          <i class="fas fa-child text-primary"></i> ${c.children_count} أطفال
        </div>
        ${c.has_disability ? `<div style="display:flex;align-items:center;gap:6px;color:var(--danger)"><i class="fas fa-wheelchair"></i> يوجد إعاقة</div>` : ''}
        ${c.has_chronic_illness ? `<div style="display:flex;align-items:center;gap:6px;color:var(--warning)"><i class="fas fa-heartbeat"></i> مرض مزمن</div>` : ''}
      </div>

      <div class="d-flex justify-between align-center">
        ${renderPriority(c.priority_score)}
        <div style="display:flex;align-items:center;gap:8px">
          ${c.pledge_count > 0 ? `<span class="badge badge-info"><i class="fas fa-handshake"></i> ${c.pledge_count} تعهد</span>` : ''}
          ${isApproved ? `<button class="btn btn-primary btn-sm" onclick="event.stopPropagation();pledgeHelp(${c.id})">
            <i class="fas fa-heart"></i> أريد المساعدة
          </button>` : `<span class="badge badge-secondary">مُتعهد به</span>`}
        </div>
      </div>
    </div>
  `;
}

async function openCaseDetail(caseId) {
  selectedCaseId = caseId;
  openModal('case-detail-modal');

  const body = document.getElementById('case-detail-body');
  body.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>جارٍ التحميل...</p></div>';

  const res = await apiRequest(`/donors/case/${caseId}`);
  if (!res || !res.ok) {
    body.innerHTML = '<div class="empty-state"><i class="fas fa-exclamation-circle"></i><h3>تعذر تحميل البيانات</h3></div>';
    return;
  }

  const { case: c, myPledge } = res.data;
  if (c.help_types && typeof c.help_types === 'string') {
    try { c.help_types = JSON.parse(c.help_types); } catch (e) { c.help_types = []; }
  }

  const pledgeBtn = document.getElementById('modal-pledge-btn');
  if (myPledge && myPledge.status !== 'cancelled') {
    pledgeBtn.textContent = 'لديك تعهد نشط';
    pledgeBtn.disabled = true;
  } else if (c.status !== 'approved') {
    pledgeBtn.textContent = 'مُتعهد به من متبرع آخر';
    pledgeBtn.disabled = true;
  } else {
    pledgeBtn.innerHTML = '<i class="fas fa-heart"></i> أريد المساعدة';
    pledgeBtn.disabled = false;
    pledgeBtn.onclick = () => pledgeHelp(caseId);
  }

  body.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:20px">
      ${renderHelpTypes(c.help_types)}
      ${renderStatus(c.status)}
    </div>

    <div style="background:var(--gray-50);padding:16px;border-radius:var(--radius-sm);margin-bottom:20px;line-height:2">
      <p style="font-size:0.95rem;color:var(--gray-700)">${c.description}</p>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:16px;margin-bottom:20px">
      ${infoCard('fa-users', 'عدد الأفراد', c.family_size + ' أفراد')}
      ${infoCard('fa-child', 'عدد الأطفال', c.children_count + ' أطفال')}
      ${infoCard('fa-home', 'السكن', c.housing_type === 'rented' ? 'إيجار' : 'ملك')}
      ${infoCard('fa-map-marker-alt', 'المدينة', c.city || 'غير محدد')}
      ${c.has_disability ? infoCard('fa-wheelchair', 'إعاقة', 'نعم', 'var(--danger)') : ''}
      ${c.has_chronic_illness ? infoCard('fa-heartbeat', 'مرض مزمن', 'نعم', 'var(--warning)') : ''}
      ${!c.has_breadwinner ? infoCard('fa-exclamation-triangle', 'المعيل', 'لا يوجد معيل', 'var(--danger)') : ''}
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;background:var(--accent-xlight);padding:14px;border-radius:var(--radius-sm)">
      <span style="font-weight:600;color:var(--primary-dark)">نقاط الأولوية:</span>
      ${renderPriority(c.priority_score)}
    </div>

    <p class="text-muted mt-3" style="font-size:0.82rem;text-align:center">
      <i class="fas fa-shield-alt"></i> البيانات الشخصية للأسرة محمية. التواصل يتم عبر الإدارة فقط.
    </p>
  `;
}

function infoCard(icon, label, value, color = 'var(--primary)') {
  return `
    <div style="background:var(--white);border:1px solid var(--gray-200);border-radius:var(--radius-sm);padding:14px;text-align:center">
      <i class="fas ${icon}" style="color:${color};font-size:1.3rem;margin-bottom:6px;display:block"></i>
      <div style="font-size:0.78rem;color:var(--gray-500);margin-bottom:2px">${label}</div>
      <div style="font-weight:700;color:var(--gray-800);font-size:0.95rem">${value}</div>
    </div>
  `;
}

async function pledgeHelp(caseId) {
  const notes = prompt('ملاحظات إضافية (اختياري):');
  if (notes === null) return; // cancelled

  const res = await apiRequest(`/donors/pledge/${caseId}`, {
    method: 'POST',
    body: JSON.stringify({ notes: notes || '' })
  });

  if (!res || !res.ok) {
    showAlert(res?.data?.message || 'حدث خطأ', 'error');
    return;
  }

  showAlert(res.data.message, 'success');
  closeModal('case-detail-modal');
  await loadStats();
  await loadCases();
}

async function loadMyDonations() {
  const container = document.getElementById('donations-list');
  if (!container) return;

  container.innerHTML = '<div class="loading-state"><div class="spinner"></div></div>';

  const res = await apiRequest('/donors/my-donations');
  if (!res || !res.ok) {
    container.innerHTML = '<div class="empty-state"><i class="fas fa-exclamation-circle"></i><h3>تعذر التحميل</h3></div>';
    return;
  }

  const donations = res.data.donations;
  if (donations.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i class="fas fa-heart"></i>
        <h3>لا توجد تبرعات بعد</h3>
        <p>ابدأ بتصفح الحالات وتقديم المساعدة</p>
        <button class="btn btn-primary mt-3" onclick="showSection('browse')">
          <i class="fas fa-search"></i> تصفح الحالات
        </button>
      </div>`;
    return;
  }

  const donationStatusLabels = {
    pledged: { label: 'متعهد', class: 'status-pledged' },
    in_progress: { label: 'جارٍ التنفيذ', class: 'status-needs_docs' },
    completed: { label: 'مكتمل', class: 'status-completed' },
    cancelled: { label: 'ملغي', class: 'status-rejected' }
  };

  container.innerHTML = `
    <div class="table-wrapper">
      <table class="table">
        <thead>
          <tr>
            <th>#</th>
            <th>الحالة</th>
            <th>أنواع المساعدة</th>
            <th>المدينة</th>
            <th>عدد الأفراد</th>
            <th>حالة التبرع</th>
            <th>تاريخ التعهد</th>
          </tr>
        </thead>
        <tbody>
          ${donations.map((d, i) => {
    const st = donationStatusLabels[d.status] || { label: d.status, class: '' };
    return `
              <tr>
                <td>${i + 1}</td>
                <td>حالة #${d.request_id}</td>
                <td>${renderHelpTypes(d.help_types)}</td>
                <td>${d.city || '—'}</td>
                <td>${d.family_size} أفراد</td>
                <td><span class="status-badge ${st.class}">${st.label}</span></td>
                <td>${formatDate(d.pledge_date)}</td>
              </tr>`;
  }).join('')}
        </tbody>
      </table>
    </div>`;
}

function goToPage(page) {
  currentPage = page;
  loadCases();
  document.getElementById('section-browse').scrollTop = 0;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
