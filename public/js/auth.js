document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');

  if (loginForm) {
    redirectIfLoggedIn();
    loginForm.addEventListener('submit', handleLogin);
  }

  if (registerForm) {
    redirectIfLoggedIn();
    initRegisterForm();
    registerForm.addEventListener('submit', handleRegister);
  }
});

async function handleLogin(e) {
  e.preventDefault();
  const form = e.target;
  const btn = form.querySelector('[type=submit]');
  const alertContainer = document.getElementById('login-alert');

  const identifier = form.querySelector('#identifier').value.trim();
  const password = form.querySelector('#password').value;

  if (!identifier || !password) {
    showAlert('يرجى إدخال رقم الهاتف/البريد وكلمة المرور', 'error', alertContainer);
    return;
  }

  setButtonLoading(btn, true);

  const isEmail = identifier.includes('@');
  const payload = isEmail ? { email: identifier, password } : { phone: identifier, password };

  const res = await apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

  setButtonLoading(btn, false);

  if (!res || !res.ok) {
    showAlert(res?.data?.message || 'حدث خطأ في تسجيل الدخول', 'error', alertContainer);
    return;
  }

  setAuth(res.data.token, res.data.user);
  showAlert('تم تسجيل الدخول بنجاح! جارٍ التحويل...', 'success', alertContainer);

  const rolePages = {
    admin: '/admin-dashboard.html',
    donor: '/donor-dashboard.html',
    family: '/family-dashboard.html'
  };

  setTimeout(() => {
    window.location.href = rolePages[res.data.user.role] || '/';
  }, 800);
}

function initRegisterForm() {
  const roleSelect = document.getElementById('role');
  const donorTypeGroup = document.getElementById('donor-type-group');
  const licenseGroup = document.getElementById('license-group');
  const donorTypeSelect = document.getElementById('donor_type');

  if (roleSelect) {
    roleSelect.addEventListener('change', () => {
      const isDonor = roleSelect.value === 'donor';
      if (donorTypeGroup) donorTypeGroup.style.display = isDonor ? 'block' : 'none';
      if (licenseGroup) licenseGroup.style.display = 'none';
    });
  }

  if (donorTypeSelect) {
    donorTypeSelect.addEventListener('change', () => {
      const isCharity = donorTypeSelect.value === 'charity';
      if (licenseGroup) licenseGroup.style.display = isCharity ? 'block' : 'none';
    });
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const form = e.target;
  const btn = form.querySelector('[type=submit]');
  const alertContainer = document.getElementById('register-alert');

  const data = {
    name: form.querySelector('#name').value.trim(),
    phone: form.querySelector('#phone').value.trim(),
    email: form.querySelector('#email')?.value.trim() || undefined,
    password: form.querySelector('#password').value,
    role: form.querySelector('#role').value,
    city: form.querySelector('#city')?.value.trim() || undefined,
    donor_type: form.querySelector('#donor_type')?.value || undefined,
    license_number: form.querySelector('#license_number')?.value.trim() || undefined
  };

  // Frontend validation
  if (!data.name || data.name.length < 2) {
    showAlert('يرجى إدخال الاسم الكامل', 'error', alertContainer);
    return;
  }
  if (!data.phone) {
    showAlert('يرجى إدخال رقم الهاتف', 'error', alertContainer);
    return;
  }
  if (!data.password || data.password.length < 6) {
    showAlert('كلمة المرور يجب أن تكون 6 أحرف على الأقل', 'error', alertContainer);
    return;
  }

  const confirmPass = form.querySelector('#confirm_password')?.value;
  if (confirmPass !== undefined && confirmPass !== data.password) {
    showAlert('كلمة المرور وتأكيدها غير متطابقتين', 'error', alertContainer);
    return;
  }

  if (!data.role) {
    showAlert('يرجى اختيار نوع الحساب', 'error', alertContainer);
    return;
  }

  if (data.role === 'donor' && data.donor_type === 'charity' && !data.license_number) {
    showAlert('رقم الترخيص مطلوب للجمعيات الخيرية', 'error', alertContainer);
    return;
  }

  // Remove undefined values
  Object.keys(data).forEach(k => { if (data[k] === undefined || data[k] === '') delete data[k]; });

  setButtonLoading(btn, true);

  const res = await apiRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify(data)
  });

  setButtonLoading(btn, false);

  if (!res || !res.ok) {
    showAlert(res?.data?.message || 'حدث خطأ في إنشاء الحساب', 'error', alertContainer);
    return;
  }

  setAuth(res.data.token, res.data.user);
  showAlert('تم إنشاء الحساب بنجاح! جارٍ التحويل...', 'success', alertContainer);

  const rolePages = {
    family: '/family-dashboard.html',
    donor: '/donor-dashboard.html'
  };

  setTimeout(() => {
    window.location.href = rolePages[res.data.user.role] || '/';
  }, 800);
}
