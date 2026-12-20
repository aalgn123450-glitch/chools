// =====================================================================
//  المستخدمون وصلاحيات المدرسين + تقرير الدروس
// =====================================================================
let currentUser = null;
const SESSION_KEY = 'sqr_session_user';
const CLASS_ORDER = ['الأول الابتدائي', 'الثاني الابتدائي', 'الثالث الابتدائي', 'الرابع الابتدائي', 'الخامس الابتدائي', 'السادس الابتدائي',
    'الأول المتوسط', 'الثاني المتوسط', 'الثالث المتوسط', 'الرابع الإعدادي', 'الخامس الإعدادي', 'السادس الإعدادي'];
const clsIdx = (c) => { const i = CLASS_ORDER.indexOf((c || '').trim()); return i < 0 ? 99 : i; };
const isAdmin = () => !!currentUser && currentUser.role === 'admin';
const isTeacher = () => !!currentUser && currentUser.role === 'teacher';
const ADMIN_TABS = ['tab-attendance', 'tab-designer', 'tab-students', 'tab-reports', 'tab-trep', 'tab-holidays', 'tab-leaves', 'tab-users', 'tab-settings'];
const TEACHER_TABS = ['tab-attendance', 'tab-students', 'tab-trep'];
function canAccessTab(id) {
    if (!currentUser) return false;
    return (isAdmin() ? ADMIN_TABS : TEACHER_TABS).includes(id);
}

// ---------- SHA-256 (نقي، يعمل بدون إنترنت ومن ملف محلي) ----------
function sha256(ascii) {
    function rightRotate(value, amount) { return (value >>> amount) | (value << (32 - amount)); }
    var mathPow = Math.pow, maxWord = mathPow(2, 32), i, j, result = '';
    var words = [], asciiBitLength = ascii.length * 8;
    var hash = sha256.h = sha256.h || [], k = sha256.k = sha256.k || [], primeCounter = k.length;
    var isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
if (!isComposite[candidate]) {
    for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
    hash[primeCounter] = (mathPow(candidate, .5) * maxWord) | 0;
    k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
}
    }
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) {
j = ascii.charCodeAt(i);
words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words.length] = ((asciiBitLength / maxWord) | 0);
    words[words.length] = (asciiBitLength);
    for (j = 0; j < words.length;) {
var w = words.slice(j, j += 16);
var oldHash = hash;
hash = hash.slice(0, 8);
for (i = 0; i < 64; i++) {
    var w15 = w[i - 15], w2 = w[i - 2];
    var a = hash[0], e = hash[4];
    var temp1 = hash[7] + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) + ((e & hash[5]) ^ ((~e) & hash[6])) + k[i]
        + (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0);
    var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
    hash = [(temp1 + temp2) | 0].concat(hash);
    hash[4] = (hash[4] + temp1) | 0;
}
for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) { var b = (hash[i] >> (j * 8)) & 255; result += ((b < 16) ? 0 : '') + b.toString(16); }
    return result;
}
function toBinaryString(s) { return Array.from(new TextEncoder().encode(s)).map(b => String.fromCharCode(b)).join(''); }
function randomSalt() {
    const arr = new Uint8Array(8);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(arr);
    else for (let i = 0; i < 8; i++) arr[i] = Math.floor(Math.random() * 256);
    return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
}
const hashPassword = (pw, salt) => sha256(toBinaryString(salt + ':' + pw));
const normalizeUsername = (u) => String(u || '').trim().toLowerCase();

// ---------- نطاق صلاحيات المدرس ----------
function userCovers(user, student) {
    if (!user) return false;
    if (user.role === 'admin') return true;
    const c = (student.studentClass || '').trim(), s = (student.section || '').trim();
    return (user.assignments || []).some(a => a.cls === c && (a.sec === '*' || a.sec === s));
}
const studentInScope = (st) => userCovers(currentUser, st);
const scopeStudents = (list) => isAdmin() ? list : list.filter(studentInScope);

// ---------- تسجيل الدخول ----------
async function ensureAdminUser() {
    let users = await getStoreData('users');
    if (!users.some(u => u.role === 'admin') && sdb) {
for (let i = 0; i < 40 && !usersSrv; i++) await new Promise(r => setTimeout(r, 200));
users = await getStoreData('users');
    }
    if (!users.some(u => u.role === 'admin') && (usersSrv || !sdb)) {
const salt = randomSalt();
await saveStoreData('users', {
    username: 'admin', name: 'المدير', role: 'admin', salt, passHash: hashPassword('admin', salt),
    mustChange: true, active: true, assignments: [], subject: '', createdAt: new Date().toISOString()
});
    }
}
function showLogin() { byId('login-overlay').classList.remove('hidden'); setTimeout(() => byId('login-user').focus(), 50); }
function hideLogin() { byId('login-overlay').classList.add('hidden'); }

async function initAuth() {
    await ensureAdminUser();
    const [settings, users] = await Promise.all([getStoreData('settings'), getStoreData('users')]);
    byId('login-school').textContent = settings.find(s => s.key === 'schoolName')?.value || '';
    byId('login-default-hint').classList.toggle('hidden', !users.some(u => u.role === 'admin' && u.mustChange));
    let saved = null;
    try { saved = sessionStorage.getItem(SESSION_KEY); } catch (e) {}
    if (saved) {
const u = users.find(x => x.username === saved && x.active !== false);
if (u) { currentUser = u; hideLogin(); applyRoleUI(); return; }
    }
    showLogin();
}

async function doLogin(e) {
    e.preventDefault();
    const un = normalizeUsername(byId('login-user').value);
    const pw = byId('login-pass').value;
    const users = await getStoreData('users');
    const u = users.find(x => x.username === un);
    const err = byId('login-error');
    const ok = !!u && hashPassword(pw, u.salt) === u.passHash;
    if (!ok) { err.textContent = 'اسم المستخدم أو كلمة المرور غير صحيحة.'; err.classList.remove('hidden'); playErrorSound(); return; }
    if (u.active === false) { err.textContent = 'هذا الحساب موقوف. يرجى مراجعة المدير.'; err.classList.remove('hidden'); return; }
    err.classList.add('hidden');
    currentUser = u;
    try { sessionStorage.setItem(SESSION_KEY, u.username); } catch (e2) {}
    byId('login-pass').value = '';
    hideLogin();
    await onLoginSuccess();
}

async function onLoginSuccess() {
    applyRoleUI();
    await populateSubjectSelects();
    await loadStudents();
    loadSettings();
    switchTab('tab-attendance');
    if (isAdmin() && currentUser.mustChange) {
alert('تنبيه: كلمة مرور المدير الحالية هي الافتراضية. يرجى تغييرها الآن.');
openPasswordModal();
    }
}

function logout() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    location.reload();
}

function applyRoleUI() {
    ADMIN_TABS.forEach(t => {
const b = byId('btn-' + t.replace('tab-', ''));
if (b) b.classList.toggle('hidden', !canAccessTab(t));
    });
    byId('btn-trep-label').textContent = isAdmin() ? 'تقارير المدرسين' : 'التقارير';
    byId('btn-tests').classList.toggle('hidden', !isAdmin());
    const badge = byId('user-badge');
    badge.textContent = (isAdmin() ? '👑 ' : '👤 ') + currentUser.name + (isTeacher() && currentUser.subject ? ' — ' + currentUser.subject : '');
    ['user-badge', 'btn-pw', 'btn-logout'].forEach(id => byId(id).classList.remove('hidden'));
    // المدرس يسجل حضور الدروس فقط
    byId('scan-type-container').classList.toggle('hidden', !isAdmin());
    if (isTeacher()) byId('scan-type').value = 'lesson';
    toggleLessonSelect();
}

function applyTeacherSubjectRestriction() {
    if (!isTeacher()) return;
    const sub = (currentUser.subject || '').trim();
    if (!sub) return;
    const sel = byId('scan-subject');
    sel.innerHTML = '';
    const o = document.createElement('option'); o.value = sub; o.textContent = sub; sel.appendChild(o);
}

function restrictStudentClassOptions() {
    if (isAdmin()) return;
    const allowed = new Set((currentUser.assignments || []).map(a => a.cls));
    const sel = byId('student-class');
    [...sel.options].forEach(o => { o.hidden = !allowed.has(o.value); o.disabled = !allowed.has(o.value); });
    if (sel.selectedOptions[0] && sel.selectedOptions[0].disabled) {
const first = [...sel.options].find(o => !o.disabled);
if (first) sel.value = first.value;
    }
}

// ---------- تغيير كلمة المرور ----------
function openPasswordModal() {
    byId('pw-form').reset();
    byId('pw-modal').classList.remove('hidden');
}
function closePasswordModal() { byId('pw-modal').classList.add('hidden'); }
async function savePassword(e) {
    e.preventDefault();
    const oldPw = byId('pw-old').value, n1 = byId('pw-new').value, n2 = byId('pw-new2').value;
    if (hashPassword(oldPw, currentUser.salt) !== currentUser.passHash) return alert('كلمة المرور الحالية غير صحيحة.');
    if (n1.length < 4) return alert('كلمة المرور الجديدة يجب ألا تقل عن 4 أحرف.');
    if (n1 !== n2) return alert('تأكيد كلمة المرور غير مطابق.');
    const salt = randomSalt();
    currentUser = Object.assign({}, currentUser, { salt, passHash: hashPassword(n1, salt), mustChange: false });
    await saveStoreData('users', currentUser);
    closePasswordModal();
    alert('تم تغيير كلمة المرور بنجاح.');
}

// ---------- إدارة المستخدمين (للمدير) ----------
let editingUsername = null;
let modalAssign = [];          // [{cls, sec}]  sec = '*' تعني كل الشعب
let assignStudentCombos = [];  // [{cls, sec}] من بيانات الطلاب

function assignmentsSummary(u) {
    if (u.role === 'admin') return '<span class="text-gray-500">كل الصفوف والشعب</span>';
    const g = new Map();
    (u.assignments || []).forEach(a => { if (!g.has(a.cls)) g.set(a.cls, []); g.get(a.cls).push(a.sec); });
    if (!g.size) return '<span class="text-red-500 text-xs">لم تُحدَّد صفوف</span>';
    return [...g].sort((x, y) => clsIdx(x[0]) - clsIdx(y[0])).map(([c, s]) =>
`<span class="inline-block bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-full px-2 py-0.5 text-xs ml-1 mb-1">${escHtml(c)}: ${s.includes('*') ? 'كل الشعب' : s.map(escHtml).join('، ')}</span>`).join('');
}

async function loadUsersTab() {
    const users = (await getStoreData('users')).sort((a, b) => (a.role === 'admin' ? 0 : 1) - (b.role === 'admin' ? 0 : 1) || (a.name || '').localeCompare(b.name || '', 'ar'));
    const tb = byId('users-table-body');
    tb.innerHTML = '';
    users.forEach(u => {
const tr = document.createElement('tr');
tr.className = 'hover:bg-gray-50';
const self = currentUser && u.username === currentUser.username;
const status = u.active === false ? '<span class="px-2 py-1 rounded text-xs font-bold bg-gray-200 text-gray-600">موقوف</span>' : '<span class="px-2 py-1 rounded text-xs font-bold bg-green-100 text-green-700">فعّال</span>';
tr.innerHTML = `
    <td class="p-3 font-bold">${escHtml(u.name)}</td>
    <td class="p-3 font-mono text-xs" dir="ltr">${escHtml(u.username)}</td>
    <td class="p-3">${u.role === 'admin' ? '<span class="px-2 py-1 rounded text-xs font-bold bg-amber-100 text-amber-700">مدير</span>' : '<span class="px-2 py-1 rounded text-xs font-bold bg-blue-100 text-blue-700">مدرس</span>'}</td>
    <td class="p-3">${u.role === 'teacher' ? (escHtml(u.subject) || '<span class="text-gray-400">—</span>') : '—'}</td>
    <td class="p-3">${assignmentsSummary(u)}</td>
    <td class="p-3">${status}</td>
    <td class="p-3 text-center whitespace-nowrap">
        <button onclick="openUserModal('${escHtml(u.username)}')" class="bg-blue-600 text-white px-2 py-1 rounded text-xs">تعديل</button>
        ${self ? '' : `<button onclick="toggleUserActive('${escHtml(u.username)}')" class="bg-amber-500 text-white px-2 py-1 rounded text-xs">${u.active === false ? 'تفعيل' : 'إيقاف'}</button>
        <button onclick="deleteUser('${escHtml(u.username)}')" class="bg-red-600 text-white px-2 py-1 rounded text-xs">حذف</button>`}
    </td>`;
tb.appendChild(tr);
    });
}

async function openUserModal(username) {
    byId('user-form').reset();
    editingUsername = username || null;
    const students = await getStoreData('students');
    const seen = new Set();
    assignStudentCombos = [];
    students.forEach(st => {
const cls = (st.studentClass || '').trim(), sec = (st.section || '').trim();
if (!cls || !sec) return;
const k = cls + '||' + sec;
if (!seen.has(k)) { seen.add(k); assignStudentCombos.push({ cls, sec }); }
    });
    const subs = await getSubjects();
    byId('u-subject').innerHTML = '<option value="">كل المواد (بدون تحديد)</option>' + subs.map(s => `<option value="${escHtml(s)}">${escHtml(s)}</option>`).join('');
    modalAssign = [];
    let u = null;
    if (editingUsername) {
u = (await getStoreData('users')).find(x => x.username === editingUsername);
if (!u) return;
byId('user-modal-title').textContent = 'تعديل المستخدم';
byId('u-name').value = u.name || '';
byId('u-username').value = u.username;
byId('u-username').readOnly = true;
byId('u-username').classList.add('bg-gray-100');
byId('u-password').required = false;
byId('u-password-hint').textContent = 'اتركه فارغاً للإبقاء على كلمة المرور الحالية.';
byId('u-active').checked = u.active !== false;
if (u.subject && !subs.includes(u.subject)) byId('u-subject').insertAdjacentHTML('beforeend', `<option value="${escHtml(u.subject)}">${escHtml(u.subject)}</option>`);
byId('u-subject').value = u.subject || '';
modalAssign = JSON.parse(JSON.stringify(u.assignments || []));
    } else {
byId('user-modal-title').textContent = 'إضافة مدرس جديد';
byId('u-username').readOnly = false;
byId('u-username').classList.remove('bg-gray-100');
byId('u-password').required = true;
byId('u-password-hint').textContent = '4 أحرف على الأقل.';
byId('u-active').checked = true;
    }
    const isAdm = !!u && u.role === 'admin';
    byId('u-teacher-fields').classList.toggle('hidden', isAdm);
    byId('u-class-select').innerHTML = CLASS_ORDER.map(c => `<option value="${c}">${c}</option>`).join('');
    renderAssignUI();
    byId('user-modal').classList.remove('hidden');
}
function closeUserModal() { byId('user-modal').classList.add('hidden'); editingUsername = null; }

function renderAssignUI() {
    const m = new Map();
    const add = (cls, sec) => { if (!m.has(cls)) m.set(cls, new Set()); if (sec && sec !== '*') m.get(cls).add(sec); };
    assignStudentCombos.forEach(a => add(a.cls, a.sec));
    modalAssign.forEach(a => add(a.cls, a.sec));
    const box = byId('u-assign-box');
    if (!m.size) { box.innerHTML = '<p class="text-xs text-gray-400 p-2">لا توجد صفوف/شعب بعد. أضف طلاباً أولاً أو استخدم الإضافة اليدوية أدناه.</p>'; return; }
    const has = (cls, sec) => modalAssign.some(a => a.cls === cls && a.sec === sec);
    box.innerHTML = [...m].sort((x, y) => clsIdx(x[0]) - clsIdx(y[0]) || x[0].localeCompare(y[0], 'ar')).map(([cls, secs]) => {
const all = has(cls, '*');
const secHtml = [...secs].sort((a, b) => a.localeCompare(b, 'ar')).map(sec => `
    <label class="inline-flex items-center gap-1 border rounded-full px-2 py-1 text-xs ${all || has(cls, sec) ? 'bg-indigo-50 border-indigo-300' : 'bg-white'}">
        <input type="checkbox" ${all || has(cls, sec) ? 'checked' : ''} ${all ? 'disabled' : ''} data-cls="${escHtml(cls)}" data-sec="${escHtml(sec)}" onchange="toggleAssign(this.dataset.cls, this.dataset.sec, this.checked)">
        شعبة ${escHtml(sec)}</label>`).join('');
return `<div class="border rounded-lg p-2 bg-white">
    <label class="flex items-center gap-2 text-sm font-bold">
        <input type="checkbox" ${all ? 'checked' : ''} data-cls="${escHtml(cls)}" data-sec="*" onchange="toggleAssign(this.dataset.cls, '*', this.checked)">
        ${escHtml(cls)} <span class="text-xs font-normal text-gray-500">(كل الشعب)</span></label>
    <div class="flex flex-wrap gap-2 mt-2">${secHtml || '<span class="text-xs text-gray-400">لا توجد شعب مسجلة لهذا الصف</span>'}</div></div>`;
    }).join('');
}
function toggleAssign(cls, sec, checked) {
    if (sec === '*') {
modalAssign = modalAssign.filter(a => a.cls !== cls);
if (checked) modalAssign.push({ cls, sec: '*' });
    } else {
modalAssign = modalAssign.filter(a => !(a.cls === cls && a.sec === sec));
if (checked) modalAssign.push({ cls, sec });
    }
    renderAssignUI();
}
function addManualAssign() {
    const cls = byId('u-class-select').value, sec = byId('u-section-input').value.trim();
    if (!sec) return alert('اكتب اسم الشعبة (مثال: أ).');
    if (!modalAssign.some(a => a.cls === cls && (a.sec === sec || a.sec === '*'))) modalAssign.push({ cls, sec });
    byId('u-section-input').value = '';
    renderAssignUI();
}

async function saveUser(e) {
    e.preventDefault();
    const name = byId('u-name').value.trim();
    const username = normalizeUsername(byId('u-username').value);
    const password = byId('u-password').value;
    if (!name || !username) return alert('الاسم واسم المستخدم مطلوبان.');
    if (/\s/.test(username)) return alert('اسم المستخدم لا يجوز أن يحتوي على مسافات.');
    const users = await getStoreData('users');
    let u;
    if (editingUsername) {
u = users.find(x => x.username === editingUsername);
if (!u) return;
    } else {
if (users.some(x => x.username === username)) return alert('اسم المستخدم مستخدم من قبل، اختر اسماً آخر.');
if (password.length < 4) return alert('كلمة المرور يجب ألا تقل عن 4 أحرف.');
u = { username, role: 'teacher', createdAt: new Date().toISOString(), mustChange: false };
    }
    u.name = name;
    if (password) {
if (password.length < 4) return alert('كلمة المرور يجب ألا تقل عن 4 أحرف.');
u.salt = randomSalt(); u.passHash = hashPassword(password, u.salt); u.mustChange = false;
    }
    u.active = byId('u-active').checked;
    if (u.role === 'teacher') {
u.subject = byId('u-subject').value;
u.assignments = modalAssign;
if (!u.assignments.length && !await appConfirm('لم تحدد أي صف أو شعبة لهذا المدرس، ولن يرى أي طالب. هل تريد المتابعة؟')) return;
    }
    await saveStoreData('users', u);
    if (currentUser && u.username === currentUser.username) currentUser = u;
    closeUserModal();
    await loadUsersTab();
    alert(editingUsername ? 'تم تحديث بيانات المستخدم.' : 'تمت إضافة المدرس بنجاح.');
}

async function toggleUserActive(username) {
    const users = await getStoreData('users');
    const u = users.find(x => x.username === username);
    if (!u) return;
    if (u.role === 'admin' && u.active !== false && users.filter(x => x.role === 'admin' && x.active !== false).length <= 1) return alert('لا يمكن إيقاف المدير الوحيد.');
    u.active = u.active === false;
    await saveStoreData('users', u);
    loadUsersTab();
}
async function deleteUser(username) {
    const users = await getStoreData('users');
    const u = users.find(x => x.username === username);
    if (!u) return;
    if (u.role === 'admin' && users.filter(x => x.role === 'admin').length <= 1) return alert('لا يمكن حذف المدير الوحيد.');
    if (!await appConfirm(`هل تريد حذف المستخدم (${u.name})؟ ستبقى سجلات الحضور التي سجلها محفوظة.`)) return;
    await deleteStoreData('users', username);
    loadUsersTab();
}
