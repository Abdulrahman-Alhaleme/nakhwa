const API_BASE = '/api';

const helpTypeLabels = {
  food: { label: 'غذائية', icon: 'fa-utensils' },
  financial: { label: 'مالية', icon: 'fa-coins' },
  medical: { label: 'طبية', icon: 'fa-heartbeat' },
  educational: { label: 'تعليمية', icon: 'fa-graduation-cap' },
  rent: { label: 'إيجار', icon: 'fa-home' },
  other: { label: 'أخرى', icon: 'fa-ellipsis-h' }
};

const statusLabels = {
  pending: { label: 'قيد المراجعة', class: 'status-pending', icon: 'fa-clock' },
  needs_docs: { label: 'مطلوب مستندات', class: 'status-needs_docs', icon: 'fa-file-upload' },
  approved: { label: 'معتمد', class: 'status-approved', icon: 'fa-check-circle' },
  rejected: { label: 'مرفوض', class: 'status-rejected', icon: 'fa-times-circle' },
  pledged: { label: 'تم التعهد', class: 'status-pledged', icon: 'fa-handshake' },
  completed: { label: 'مكتمل', class: 'status-completed', icon: 'fa-check-double' }
};

// Token management
function getToken() { return localStorage.getItem('sanad_token'); }
function getUser() {
  try { return JSON.parse(localStorage.getItem('sanad_user')) || null; }
  catch (e) { return null; }
}
function setAuth(token, user) {
  localStorage.setItem('sanad_token', token);
  localStorage.setItem('sanad_user', JSON.stringify(user));
}
function clearAuth() {
  localStorage.removeItem('sanad_token');
  localStorage.removeItem('sanad_user');
}

// API helper
async function apiRequest(endpoint, options = {}) {
  const token = getToken();
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  try {
    const response = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
    const data = await response.json();

    if (response.status === 401) {
      clearAuth();
      window.location.href = '/login.html';
      return null;
    }

    return { ok: response.ok, status: response.status, data };
  } catch (err) {
    console.error('API Error:', err);
    return { ok: false, status: 0, data: { success: false, message: 'خطأ في الاتصال بالخادم' } };
  }
}

// Alert system
function showAlert(message, type = 'info', container = null, duration = 5000) {
  const icons = { success: 'fa-check-circle', error: 'fa-exclamation-circle', warning: 'fa-exclamation-triangle', info: 'fa-info-circle' };
  const alertEl = document.createElement('div');
  alertEl.className = `alert alert-${type}`;
  alertEl.innerHTML = `
    <i class="fas ${icons[type] || icons.info}"></i>
    <span>${message}</span>
    <button class="alert-close" onclick="this.parentElement.remove()">✕</button>
  `;

  const target = container || document.getElementById('alert-container') || document.body;
  target.prepend(alertEl);

  if (duration > 0) {
    setTimeout(() => { if (alertEl.parentElement) alertEl.remove(); }, duration);
  }
  return alertEl;
}

// Button loading state
function setButtonLoading(btn, loading, originalText = null) {
  if (loading) {
    btn.dataset.originalText = btn.innerHTML;
    btn.innerHTML = '<span style="opacity:0.7">جارٍ التحميل...</span>';
    btn.disabled = true;
    btn.classList.add('btn-loading');
  } else {
    btn.innerHTML = originalText || btn.dataset.originalText || btn.innerHTML;
    btn.disabled = false;
    btn.classList.remove('btn-loading');
  }
}

// Format date in Arabic
function formatDate(dateStr, includeTime = false) {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  const options = { year: 'numeric', month: 'long', day: 'numeric', calendar: 'gregory' };
  if (includeTime) { options.hour = '2-digit'; options.minute = '2-digit'; }
  return date.toLocaleDateString('ar-JO', options);
}

// Format file size
function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// Render help types as chips
function renderHelpTypes(types) {
  if (!types || !Array.isArray(types)) return '';
  return types.map(t => {
    const info = helpTypeLabels[t] || { label: t, icon: 'fa-question' };
    return `<span class="help-type-chip"><i class="fas ${info.icon}"></i> ${info.label}</span>`;
  }).join(' ');
}

// Render status badge
function renderStatus(status) {
  const info = statusLabels[status] || { label: status, class: 'badge-secondary', icon: 'fa-question' };
  return `<span class="status-badge ${info.class}"><i class="fas ${info.icon}"></i> ${info.label}</span>`;
}

// Priority badge
function renderPriority(score) {
  let cls = 'low', label = 'منخفضة';
  if (score >= 70) { cls = 'high'; label = 'عالية جداً'; }
  else if (score >= 50) { cls = 'medium'; label = 'متوسطة'; }
  else if (score >= 30) { cls = 'low'; label = 'منخفضة'; }
  return `<span class="priority-score ${cls}"><i class="fas fa-fire"></i> ${score} — ${label}</span>`;
}

// Modal helpers
function openModal(id) {
  const m = document.getElementById(id);
  if (m) { m.classList.add('active'); document.body.style.overflow = 'hidden'; }
}
function closeModal(id) {
  const m = document.getElementById(id);
  if (m) { m.classList.remove('active'); document.body.style.overflow = ''; }
}

// Close modal on overlay click
document.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal-overlay')) {
    e.target.classList.remove('active');
    document.body.style.overflow = '';
  }
});

// Escape key closes modals
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay.active').forEach(m => {
      m.classList.remove('active');
      document.body.style.overflow = '';
    });
  }
});

// Sidebar toggle (for dashboard pages)
function initSidebar() {
  const sidebar = document.querySelector('.sidebar');
  const hamburger = document.querySelector('.hamburger');
  if (!sidebar || !hamburger) return;

  let overlay = document.querySelector('.mobile-menu-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.className = 'mobile-menu-overlay';
    document.body.appendChild(overlay);
  }

  hamburger.addEventListener('click', () => {
    sidebar.classList.toggle('open');
    overlay.classList.toggle('active');
  });

  overlay.addEventListener('click', () => {
    sidebar.classList.remove('open');
    overlay.classList.remove('active');
  });
}

// Sidebar active link
function setActiveSidebarLink(id) {
  document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
  const link = document.getElementById(id);
  if (link) link.classList.add('active');
}

// Check auth and redirect
function requireAuth(expectedRole) {
  const token = getToken();
  const user = getUser();
  if (!token || !user) {
    window.location.href = '/login.html';
    return null;
  }
  if (expectedRole && user.role !== expectedRole) {
    const rolePages = { admin: '/admin-dashboard.html', donor: '/donor-dashboard.html', family: '/family-dashboard.html' };
    window.location.href = rolePages[user.role] || '/login.html';
    return null;
  }
  return user;
}

// Redirect if already logged in
function redirectIfLoggedIn() {
  const user = getUser();
  if (user && getToken()) {
    const rolePages = { admin: '/admin-dashboard.html', donor: '/donor-dashboard.html', family: '/family-dashboard.html' };
    window.location.href = rolePages[user.role] || '/';
  }
}

// Update notification badge
async function updateNotificationBadge() {
  const res = await apiRequest('/auth/me');
  if (res && res.ok) {
    const count = res.data.unreadNotifications;
    const badges = document.querySelectorAll('.notif-badge');
    badges.forEach(b => {
      b.textContent = count || '';
      b.style.display = count > 0 ? 'flex' : 'none';
    });
  }
}

// Load and display notifications
async function loadNotifications() {
  const res = await apiRequest('/auth/notifications');
  if (!res || !res.ok) return;

  const container = document.getElementById('notifications-list');
  if (!container) return;

  const notifs = res.data.notifications;
  if (notifs.length === 0) {
    container.innerHTML = '<div class="empty-state"><i class="fas fa-bell-slash"></i><p>لا توجد إشعارات</p></div>';
    return;
  }

  container.innerHTML = notifs.map(n => `
    <div class="notification-item ${n.is_read ? '' : 'unread'}">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
        <strong style="font-size:0.9rem">${n.title}</strong>
        ${!n.is_read ? '<span class="badge badge-danger" style="font-size:0.7rem">جديد</span>' : ''}
      </div>
      <p style="font-size:0.85rem;color:var(--gray-600);margin:0">${n.message}</p>
      <span class="notification-time">${formatDate(n.created_at, true)}</span>
    </div>
  `).join('');

  // Mark all as read
  await apiRequest('/auth/notifications/read', { method: 'PUT' });
  document.querySelectorAll('.notif-badge').forEach(b => { b.textContent = ''; b.style.display = 'none'; });
}

// Logout
function logout() {
  clearAuth();
  window.location.href = '/login.html';
}

// Pagination helper
function renderPagination(container, pagination, onPageChange) {
  if (!pagination || pagination.pages <= 1) { container.innerHTML = ''; return; }
  const { page, pages } = pagination;

  let html = '';
  if (page > 1) html += `<button class="page-btn" onclick="${onPageChange}(${page - 1})">‹ السابق</button>`;

  const start = Math.max(1, page - 2);
  const end = Math.min(pages, page + 2);
  if (start > 1) html += `<button class="page-btn" onclick="${onPageChange}(1)">1</button>${start > 2 ? '<span style="padding:8px">...</span>' : ''}`;

  for (let i = start; i <= end; i++) {
    html += `<button class="page-btn ${i === page ? 'active' : ''}" onclick="${onPageChange}(${i})">${i}</button>`;
  }

  if (end < pages) html += `${end < pages - 1 ? '<span style="padding:8px">...</span>' : ''}<button class="page-btn" onclick="${onPageChange}(${pages})">${pages}</button>`;
  if (page < pages) html += `<button class="page-btn" onclick="${onPageChange}(${page + 1})">التالي ›</button>`;

  container.innerHTML = html;
}

// Initialize navbar
function initNavbar() {
  const user = getUser();
  const loginBtns = document.querySelectorAll('.nav-login');
  const userArea = document.querySelectorAll('.nav-user-area');

  if (user) {
    loginBtns.forEach(el => el.style.display = 'none');
    userArea.forEach(el => {
      el.style.display = 'flex';
      const nameEl = el.querySelector('.nav-user-name');
      if (nameEl) nameEl.textContent = user.name;
    });
  }
}

document.addEventListener('DOMContentLoaded', initNavbar);
