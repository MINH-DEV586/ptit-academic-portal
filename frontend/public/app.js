const form = document.querySelector('#lookup');
const input = document.querySelector('#student-id');
const errorText = document.querySelector('#form-error');
const statusText = document.querySelector('#lookup-status');
const submit = form.querySelector('button');
const login = document.querySelector('#login');
const loginStatus = document.querySelector('#login-status');
const dashboard = document.querySelector('#dashboard');
const loginSection = document.querySelector('#login-section');
let session = null;
const academic = document.querySelector('#academic');
const finance = document.querySelector('#finance');
const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function fields(items, className) {
  const list = element('dl', null, className);
  for (const [label, value] of items) {
    const group = element('div');
    group.append(element('dt', label), element('dd', value ?? '—'));
    list.append(group);
  }
  return list;
}

function table(title, headings, rows, moneyColumns = []) {
  const container = element('div', null, 'table-scroll');
  const chart = element('table');
  const header = chart.createTHead().insertRow();
  chart.createCaption().textContent = title;
  for (const heading of headings) {
    const cell = element('th', heading);
    cell.scope = 'col';
    header.append(cell);
  }
  const body = chart.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    row.forEach((value, index) => tr.append(element('td', value, moneyColumns.includes(index) ? 'money' : '')));
  }
  container.append(chart);
  return container;
}

function showAcademic(result) {
  document.querySelector('#quick-academic').textContent = result.data?.results.length
    ? 'GPA hệ 4 · ' + result.data.summary.gpa4 : 'Xem hồ sơ và bảng điểm';
  if (!result.data) {
    academic.replaceChildren(element('p', result.error.message, 'empty'));
    return;
  }
  const data = result.data;
  academic.replaceChildren(
    element('h3', data.fullName),
    fields([['Mã sinh viên', data.studentId], ['Lớp', data.className], ['Ngành', data.majorName], ['Khoa', data.facultyName]], 'fields'),
    fields([['GPA hệ 4', data.results.length ? data.summary.gpa4 : null], ['Tín chỉ tích lũy', data.summary.passedCredits]], 'metrics'),
  );
  if (!data.results.length) {
    academic.append(element('p', 'Chưa có điểm học phần.', 'empty'));
    return;
  }
  const terms = [...new Set(data.results.map(({ semester }) => semester))].sort().reverse();
  const label = element('label', 'Học kỳ');
  label.htmlFor = 'grade-term';
  const filter = element('select');
  filter.id = 'grade-term';
  filter.append(new Option('Tất cả học kỳ', ''), ...terms.map((term) => new Option(term, term)));
  const controls = element('div', null, 'term-filter');
  controls.append(label, filter);
  const results = element('div');
  function renderGrades() {
    const rows = data.results.filter(({ semester }) => !filter.value || semester === filter.value);
    results.replaceChildren(table('Bảng điểm', ['Học kỳ', 'Học phần', 'Tín chỉ', 'Điểm'], rows.map(
      ({ semester, courseName, credits, score10 }) => [semester, courseName, credits, score10])));
  }
  filter.addEventListener('change', renderGrades);
  renderGrades();
  academic.append(controls, results);
}

function showFinance(result) {
  document.querySelector('#quick-finance').textContent = result.data
    ? 'Còn phải đóng · ' + currency.format(result.data.summary.totalDebt) : 'Xem trạng thái học phí';
  if (!result.data) {
    finance.replaceChildren(element('p', result.error.message, 'empty'));
    return;
  }
  const { summary, semesters } = result.data;
  finance.replaceChildren(
    fields([['Còn phải đóng', currency.format(summary.totalDebt)], ['Đã đóng', currency.format(summary.totalPaid)]], 'metrics'),
    table('Học phí theo kỳ', ['Học kỳ', 'Phải đóng', 'Còn lại', 'Hạn đóng'], semesters.map(
      (item) => [item.semester, currency.format(item.totalAmount), currency.format(item.remainingAmount),
        item.dueDate.split('-').reverse().join('/')]), [1, 2])
  );
}

login.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = login.querySelector('button');
  button.disabled = true;
  loginStatus.textContent = 'Đang đăng nhập…';
  try {
    const response = await fetch('/api/v1/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(login))),
    });
    const body = await response.json();
    if (!response.ok) {
      loginStatus.textContent = body.error.message;
      return;
    }
    session = body.data;
    login.reset();
    loginSection.hidden = true;
    dashboard.hidden = false;
    document.body.classList.add('signed-in');
    document.querySelector('#workspace-nav').hidden = false;
    const roleNames = { STUDENT: 'Sinh viên', ACADEMIC_ADMIN: 'Quản trị học vụ',
      FINANCE_ADMIN: 'Quản trị tài chính', SYSTEM_ADMIN: 'Quản trị hệ thống' };
    document.querySelector('#workspace-identity').textContent =
      session.studentId + ' · ' + (roleNames[session.role] || session.role);
    input.readOnly = session.role === 'STUDENT';
    input.value = input.readOnly ? session.studentId : '';
    input.focus();
    if (input.readOnly) form.requestSubmit();
    refreshStatus();
    loadAdmin();
  } catch {
    loginStatus.textContent = 'Không thể kết nối đến Portal.';
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#logout').addEventListener('click', () => window.location.reload());

input.addEventListener('input', () => {
  input.removeAttribute('aria-invalid');
  errorText.hidden = true;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submit.disabled || !session) return;
  const id = input.value.trim().toUpperCase();
  if (!/^SV\d{7}$/.test(id)) {
    errorText.textContent = 'Mã sinh viên phải gồm SV và 7 chữ số.';
    errorText.hidden = false;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }
  input.value = id;
  input.removeAttribute('aria-invalid');
  errorText.hidden = true;
  statusText.removeAttribute('data-error');
  statusText.textContent = 'Đang tra cứu ' + id + '…';
  document.querySelector('#quick-academic').textContent = 'Đang tải hồ sơ…';
  document.querySelector('#quick-finance').textContent = 'Đang tải học phí…';
  submit.disabled = true;
  paymentHistory.replaceChildren();
  paymentForm.hidden = true;
  academic.replaceChildren(element('p', 'Đang tải hồ sơ…', 'empty'));
  finance.replaceChildren(element('p', 'Đang tải học phí…', 'empty'));

  try {
    const response = await fetch('/api/v1/portal/students/' + id + '/dashboard', {
      signal: AbortSignal.timeout(7000),
      headers: { Authorization: 'Bearer ' + session.token },
    });
    const body = await response.json();
    if (!response.ok) {
      if (body.error.details) {
        showAcademic(body.error.details.academic);
        showFinance(body.error.details.finance);
      } else {
        academic.replaceChildren(element('p', body.error.message, 'empty'));
        finance.replaceChildren(element('p', 'Không có kết quả học phí cho lần tra cứu này.', 'empty'));
      }
      if (!body.error.details) resetOverview();
      statusText.setAttribute('data-error', '');
      statusText.textContent = 'Tra cứu ' + id + ' thất bại.';
      return;
    }
    showAcademic(body.data.academic);
    showFinance(body.data.finance);
    if (body.data.finance.status === 200) {
      showPaymentForm(body.data.finance.data.semesters);
      await loadPayments(id);
    }
    statusText.textContent = body.data.partial ? 'Đã tải một phần kết quả cho ' + id + '.' : 'Đã tải kết quả cho ' + id + '.';
  } catch {
    statusText.setAttribute('data-error', '');
    resetOverview();
    statusText.textContent = 'Không thể kết nối đến cổng tra cứu. Vui lòng thử lại.';
    academic.replaceChildren(element('p', 'Chưa tải được hồ sơ.', 'empty'));
    finance.replaceChildren(element('p', 'Chưa tải được học phí.', 'empty'));
  } finally {
    submit.disabled = false;
  }
});

function resetOverview() {
  document.querySelector('#quick-academic').textContent = 'Chưa tải được hồ sơ';
  document.querySelector('#quick-finance').textContent = 'Chưa tải được học phí';
}

const navigation = document.querySelectorAll('nav a');
function updateNavigation() {
  const target = window.location.hash || '#tra-cuu';
  for (const link of navigation) {
    if (link.hash === target) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange', updateNavigation);
updateNavigation();


const paymentHistory = document.querySelector('#payment-history');
const paymentForm = document.querySelector('#payment-form');
const accountForm = document.querySelector('#account-form');
const adminStatus = document.querySelector('#admin-status');

async function api(path, body) {
  const response = await fetch('/api/v1' + path, {
    method: body ? 'POST' : 'GET',
    signal: AbortSignal.timeout(7000),
    headers: { Authorization: 'Bearer ' + session.token, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error?.message || 'Yêu cầu thất bại.');
  return json.data;
}

async function refreshStatus() {
  const target = document.querySelector('#service-status');
  const button = document.querySelector('#refresh-status');
  button.disabled = true;
  target.textContent = 'Đang kiểm tra dịch vụ…';
  try {
    const services = await api('/system/status');
    document.querySelector('#quick-services').textContent = services.filter((service) => service.available).length
      + '/' + services.length + ' dịch vụ hoạt động';
    target.replaceChildren(table('Kiểm tra kết nối', ['Dịch vụ', 'Trạng thái', 'Thời gian (ms)'],
      services.map(({ service, available, responseTimeMs }) =>
        [service, available ? 'Đang hoạt động' : 'Gián đoạn', responseTimeMs])));
  } catch {
    document.querySelector('#quick-services').textContent = 'Chưa kiểm tra được kết nối';
    target.textContent = 'Chưa lấy được trạng thái. Vui lòng thử lại.';
  } finally {
    button.disabled = false;
  }
}

async function loadPayments(id) {
  paymentHistory.textContent = 'Đang tải lịch sử thanh toán…';
  try {
    const payments = await api('/finance/payments/' + id);
    paymentHistory.replaceChildren(payments.length
      ? table('Lịch sử thanh toán', ['Học kỳ', 'Ngày', 'Mã giao dịch', 'Số tiền'],
        payments.map((item) => [item.semester, item.paymentDate.slice(0, 10), item.transactionRef,
          currency.format(item.amountPaid)]), [3])
      : element('p', 'Chưa có giao dịch.', 'empty'));
  } catch {
    paymentHistory.textContent = 'Chưa tải được lịch sử. Tra cứu lại để thử lại.';
  }
}

function showPaymentForm(invoices) {
  if (!['SYSTEM_ADMIN', 'FINANCE_ADMIN'].includes(session.role)) return;
  const select = paymentForm.elements.tuitionFeeId;
  const options = invoices.filter((item) => item.remainingAmount > 0).map((item) => {
    const option = element('option', item.semester + ' · ' + currency.format(item.remainingAmount));
    option.value = item.tuitionFeeId;
    return option;
  });
  select.replaceChildren(...options);
  paymentForm.hidden = !options.length;
}

paymentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = paymentForm.querySelector('button');
  button.disabled = true;
  submit.disabled = true;
  try {
    const data = Object.fromEntries(new FormData(paymentForm));
    await api('/finance/payments', { ...data, tuitionFeeId: Number(data.tuitionFeeId), amountPaid: Number(data.amountPaid) });
    adminStatus.textContent = 'Đã ghi nhận giao dịch.';
    paymentForm.reset();
    submit.disabled = false;
    form.requestSubmit();
  } catch (error) {
    adminStatus.textContent = error.message;
    submit.disabled = false;
  } finally {
    button.disabled = false;
  }
});

async function loadAdmin() {
  if (session.role === 'STUDENT') return;
  document.querySelector('#quan-tri').hidden = false;
  document.querySelector('#admin-link').hidden = false;
  const target = document.querySelector('#admin-data');
  target.textContent = 'Đang tải…';
  try {
    if (session.role === 'SYSTEM_ADMIN') {
      accountForm.hidden = false;
      const accounts = await api('/auth/accounts');
      target.replaceChildren(table('Tài khoản', ['Mã đăng nhập', 'Vai trò'], accounts.map(({ id, role }) => [id, role])));
    } else if (session.role === 'ACADEMIC_ADMIN') {
      const students = await api('/academic/students');
      target.replaceChildren(table('Danh sách sinh viên', ['Mã sinh viên', 'Họ tên'],
        students.map(({ studentId, fullName }) => [studentId, fullName])));
    } else {
      target.textContent = 'Tra cứu sinh viên để chọn hóa đơn cần ghi nhận thanh toán.';
    }
  } catch (error) {
    target.textContent = error.message;
  }
}

document.querySelector('#refresh-status').addEventListener('click', refreshStatus);


accountForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = accountForm.querySelector('button');
  button.disabled = true;
  try {
    const data = Object.fromEntries(new FormData(accountForm));
    await api('/auth/accounts', { ...data, id: data.id.trim().toUpperCase() });
    accountForm.reset();
    adminStatus.textContent = 'Đã tạo tài khoản.';
    await loadAdmin();
  } catch (error) {
    adminStatus.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
