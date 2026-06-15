let currentUser = null;
let currentRequestId = null;
let uploadedFiles = [];

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = requireAuth('family');
  if (!currentUser) return;

  document.getElementById('user-name').textContent = currentUser.name;
  document.getElementById('user-city').textContent = currentUser.city || '';

  initSidebar();
  await loadStats();
  await loadMyRequests();
  updateNotificationBadge();
  initSidebarNav();
});

function initSidebarNav() {
  document.getElementById('nav-dashboard')?.addEventListener('click', () => showSection('dashboard'));
  document.getElementById('nav-new-request')?.addEventListener('click', () => showSection('new-request'));
  document.getElementById('nav-my-requests')?.addEventListener('click', () => showSection('requests'));
  document.getElementById('nav-notifications')?.addEventListener('click', () => { showSection('notifications'); loadNotifications(); });
  document.getElementById('nav-logout')?.addEventListener('click', logout);
}

function showSection(name) {
  document.querySelectorAll('.dash-section').forEach(s => s.style.display = 'none');
  document.getElementById(`section-${name}`).style.display = 'block';
  document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
  document.getElementById(`nav-${name === 'new-request' ? 'new-request' : name === 'requests' ? 'my-requests' : name}`)?.classList.add('active');

  if (window.innerWidth <= 768) {
    document.querySelector('.sidebar')?.classList.remove('open');
    document.querySelector('.mobile-menu-overlay')?.classList.remove('active');
  }
}

async function loadStats() {
  const res = await apiRequest('/families/stats');
  if (!res || !res.ok) return;

  const stats = {};
  (res.data.requestStats || []).forEach(s => { stats[s.status] = parseInt(s.count); });

  document.getElementById('stat-pending').textContent = stats.pending || 0;
  document.getElementById('stat-approved').textContent = (stats.approved || 0) + (stats.pledged || 0);
  document.getElementById('stat-completed').textContent = stats.completed || 0;
  document.getElementById('stat-total').textContent = Object.values(stats).reduce((a, b) => a + b, 0);

  const badge = document.getElementById('notif-count');
  if (badge) {
    badge.textContent = res.data.unreadCount || '';
    badge.style.display = res.data.unreadCount > 0 ? 'flex' : 'none';
  }
}

async function loadMyRequests() {
  const container = document.getElementById('my-requests-list');
  if (!container) return;

  container.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>جارٍ التحميل...</p></div>';

  const res = await apiRequest('/families/my-requests');
  if (!res || !res.ok) {
    container.innerHTML = '<div class="empty-state"><i class="fas fa-exclamation-circle"></i><h3>تعذر تحميل الطلبات</h3></div>';
    return;
  }

  const requests = res.data.requests;
  if (requests.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i class="fas fa-inbox"></i>
        <h3>لا توجد طلبات مساعدة</h3>
        <p>لم تقدم أي طلب مساعدة بعد</p>
        <button class="btn btn-primary mt-3" onclick="showSection('new-request')">
          <i class="fas fa-plus"></i> تقديم طلب جديد
        </button>
      </div>`;
    return;
  }

  container.innerHTML = requests.map(r => `
    <div class="case-card ${getPriorityClass(r.priority_score)} mb-3">
      <div class="d-flex justify-between align-center flex-wrap gap-2 mb-3">
        <div>
          <h3 style="font-size:1rem;margin-bottom:4px">طلب #${r.id}</h3>
          <span class="text-muted" style="font-size:0.85rem">
            <i class="fas fa-calendar-alt"></i> ${formatDate(r.created_at)}
          </span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          ${renderStatus(r.status)}
          ${renderPriority(r.priority_score)}
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">
        ${renderHelpTypes(r.help_types)}
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:16px">
        <div class="info-item"><i class="fas fa-users text-primary"></i> <span>${r.family_size} أفراد</span></div>
        <div class="info-item"><i class="fas fa-child text-primary"></i> <span>${r.children_count} أطفال</span></div>
        <div class="info-item"><i class="fas fa-home text-primary"></i> <span>${r.housing_type === 'rented' ? 'إيجار ' + (r.rent_amount ? r.rent_amount + ' د.أ' : '') : 'ملك'}</span></div>
        <div class="info-item"><i class="fas fa-money-bill text-primary"></i> <span>دخل: ${r.monthly_income || 0} د.أ</span></div>
      </div>
      <p style="font-size:0.9rem;color:var(--gray-600);margin-bottom:16px;background:var(--gray-50);padding:12px;border-radius:8px;line-height:1.8">
        ${r.description.substring(0, 180)}${r.description.length > 180 ? '...' : ''}
      </p>
      ${r.admin_notes ? `<div class="alert alert-info" style="margin-bottom:12px"><i class="fas fa-comment-alt"></i> <strong>ملاحظة الإدارة:</strong> ${r.admin_notes}</div>` : ''}
      ${r.rejection_reason ? `<div class="alert alert-error" style="margin-bottom:12px"><i class="fas fa-times-circle"></i> <strong>سبب الرفض:</strong> ${r.rejection_reason}</div>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${r.status === 'needs_docs' || r.status === 'pending' ? `<button class="btn btn-secondary btn-sm" onclick="openUploadModal(${r.id})"><i class="fas fa-upload"></i> رفع مستندات (${r.doc_count})</button>` : `<span class="text-muted" style="font-size:0.85rem"><i class="fas fa-paperclip"></i> ${r.doc_count} مستند مرفق</span>`}
        ${r.donation_count > 0 ? `<span class="badge badge-primary"><i class="fas fa-handshake"></i> ${r.donation_count} تعهد</span>` : ''}
      </div>
    </div>
  `).join('');
}

function getPriorityClass(score) {
  if (score >= 70) return 'priority-high';
  if (score >= 40) return 'priority-medium';
  return 'priority-low';
}

// Request form
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('request-form');
  if (form) form.addEventListener('submit', handleSubmitRequest);

  // Checkbox items
  document.querySelectorAll('.checkbox-item').forEach(item => {
    item.addEventListener('click', () => {
      const input = item.querySelector('input');
      input.checked = !input.checked;
      item.classList.toggle('checked', input.checked);
    });
  });

  // Housing type toggle
  const housingSelect = document.getElementById('housing_type');
  const rentGroup = document.getElementById('rent-group');
  if (housingSelect && rentGroup) {
    housingSelect.addEventListener('change', () => {
      rentGroup.style.display = housingSelect.value === 'rented' ? 'block' : 'none';
    });
  }
});

async function handleSubmitRequest(e) {
  e.preventDefault();
  const form = e.target;
  const btn = form.querySelector('[type=submit]');
  const alertContainer = document.getElementById('request-alert');

  const helpTypes = [...form.querySelectorAll('input[name="help_types"]:checked')].map(i => i.value);

  if (helpTypes.length === 0) {
    showAlert('يرجى اختيار نوع المساعدة المطلوبة', 'error', alertContainer);
    return;
  }

  const description = form.querySelector('#description').value.trim();
  if (description.length < 20) {
    showAlert('يرجى كتابة وصف أكثر تفصيلاً للحالة (20 حرف على الأقل)', 'error', alertContainer);
    return;
  }

  const data = {
    family_size: parseInt(form.querySelector('#family_size').value),
    children_count: parseInt(form.querySelector('#children_count').value) || 0,
    elderly_count: parseInt(form.querySelector('#elderly_count').value) || 0,
    disabled_count: parseInt(form.querySelector('#disabled_count').value) || 0,
    has_disability: form.querySelector('#has_disability').checked,
    has_chronic_illness: form.querySelector('#has_chronic_illness').checked,
    has_breadwinner: form.querySelector('#has_breadwinner').checked,
    housing_type: form.querySelector('#housing_type').value,
    rent_amount: form.querySelector('#rent_amount')?.value || null,
    monthly_income: parseFloat(form.querySelector('#monthly_income').value) || 0,
    help_types: helpTypes,
    description
  };

  setButtonLoading(btn, true);
  const res = await apiRequest('/families/request', { method: 'POST', body: JSON.stringify(data) });
  setButtonLoading(btn, false);

  if (!res || !res.ok) {
    showAlert(res?.data?.message || 'حدث خطأ في تقديم الطلب', 'error', alertContainer);
    return;
  }

  currentRequestId = res.data.requestId;
  showAlert(`✅ تم تقديم طلبك بنجاح! نقاط الأولوية: ${res.data.priorityScore}`, 'success', alertContainer);
  form.reset();
  document.querySelectorAll('.checkbox-item').forEach(i => i.classList.remove('checked'));
  document.getElementById('rent-group').style.display = 'none';

  await loadStats();

  setTimeout(() => {
    showSection('requests');
    loadMyRequests();
  }, 2000);
}

// Upload modal
function openUploadModal(requestId) {
  currentRequestId = requestId;
  uploadedFiles = [];
  document.getElementById('upload-list').innerHTML = '';
  document.getElementById('upload-alert').innerHTML = '';
  openModal('upload-modal');
}

// File upload handling
document.addEventListener('DOMContentLoaded', () => {
  const dropArea = document.getElementById('drop-area');
  const fileInput = document.getElementById('file-input');
  const uploadBtn = document.getElementById('upload-btn');

  if (!dropArea) return;

  dropArea.addEventListener('click', () => fileInput.click());

  dropArea.addEventListener('dragover', (e) => { e.preventDefault(); dropArea.classList.add('drag-over'); });
  dropArea.addEventListener('dragleave', () => dropArea.classList.remove('drag-over'));
  dropArea.addEventListener('drop', (e) => {
    e.preventDefault();
    dropArea.classList.remove('drag-over');
    handleFiles([...e.dataTransfer.files]);
  });

  fileInput?.addEventListener('change', () => handleFiles([...fileInput.files]));

  uploadBtn?.addEventListener('click', submitUpload);
});

function handleFiles(files) {
  const allowed = ['image/jpeg', 'image/png', 'image/gif', 'application/pdf', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
  const maxSize = 5 * 1024 * 1024;
  const alertEl = document.getElementById('upload-alert');

  files.forEach(file => {
    if (!allowed.includes(file.type)) {
      showAlert(`الملف "${file.name}" نوع غير مسموح. يُسمح بـ: صور وPDF وDoc`, 'error', alertEl);
      return;
    }
    if (file.size > maxSize) {
      showAlert(`الملف "${file.name}" كبير جداً. الحد الأقصى 5 ميجابايت`, 'error', alertEl);
      return;
    }
    if (uploadedFiles.length >= 5) {
      showAlert('لا يمكن رفع أكثر من 5 ملفات', 'warning', alertEl);
      return;
    }
    uploadedFiles.push(file);
  });

  renderUploadList();
}

function renderUploadList() {
  const list = document.getElementById('upload-list');
  if (!list) return;

  list.innerHTML = uploadedFiles.map((f, i) => `
    <div class="uploaded-file">
      <i class="fas ${f.type.includes('image') ? 'fa-image' : 'fa-file-pdf'} text-primary"></i>
      <span class="file-name">${f.name}</span>
      <span class="file-size">${formatFileSize(f.size)}</span>
      <button class="file-remove" onclick="removeFile(${i})" title="حذف"><i class="fas fa-times"></i></button>
    </div>
  `).join('');
}

function removeFile(index) {
  uploadedFiles.splice(index, 1);
  renderUploadList();
}

async function submitUpload() {
  if (!currentRequestId || uploadedFiles.length === 0) {
    showAlert('يرجى اختيار ملف على الأقل', 'warning', document.getElementById('upload-alert'));
    return;
  }

  const btn = document.getElementById('upload-btn');
  setButtonLoading(btn, true);

  const formData = new FormData();
  formData.append('request_id', currentRequestId);
  uploadedFiles.forEach(f => formData.append('documents', f));

  const token = getToken();
  try {
    const response = await fetch('/api/uploads/documents', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` },
      body: formData
    });
    const data = await response.json();

    setButtonLoading(btn, false);

    if (!response.ok) {
      showAlert(data.message || 'فشل في رفع الملفات', 'error', document.getElementById('upload-alert'));
      return;
    }

    showAlert(`تم رفع ${data.files.length} ملف بنجاح!`, 'success', document.getElementById('upload-alert'));
    uploadedFiles = [];
    renderUploadList();

    setTimeout(() => {
      closeModal('upload-modal');
      loadMyRequests();
    }, 1500);
  } catch (err) {
    setButtonLoading(btn, false);
    showAlert('حدث خطأ في رفع الملفات', 'error', document.getElementById('upload-alert'));
  }
}
