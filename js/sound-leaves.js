function getAudioCtx() {
    if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
}
function playTone(freq, start, dur, type, vol) {
    const ctx = getAudioCtx(); if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    o.connect(g); g.connect(ctx.destination);
    const t = ctx.currentTime + start;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.3, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.05);
}
function playSuccessSound() { if (!soundEnabled) return; playTone(880, 0, 0.12, 'sine', 0.35); playTone(1320, 0.13, 0.22, 'sine', 0.35); }
function playErrorSound() { if (!soundEnabled) return; playTone(220, 0, 0.28, 'sawtooth', 0.3); playTone(150, 0.3, 0.45, 'sawtooth', 0.3); }
function updateSoundButton() { const b = byId('sound-toggle-btn'); if (b) b.innerText = soundEnabled ? '🔊 الصوت: مفعّل' : '🔇 الصوت: متوقف'; }
function toggleSound() {
    soundEnabled = !soundEnabled;
    try { localStorage.setItem('soundEnabled', soundEnabled ? '1' : '0'); } catch (e) {}
    updateSoundButton();
    if (soundEnabled) playSuccessSound();
}
// منع تكرار المسح المتواصل لنفس الرمز من الكاميرا
let lastCamScan = { value: null, time: 0 };
function onCameraScan(text) {
    const now = Date.now();
    if (text === lastCamScan.value && now - lastCamScan.time < 3000) return;
    lastCamScan = { value: text, time: now };
    processScannedQR(text);
}

// --- leaves (إجازات الطلاب) ---
const escHtml = (t) => String(t || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const findLeave = (leaves, sid, d) => leaves.find(l => l.studentId === sid && l.from <= d && d <= l.to);

async function loadLeaves() {
    const [leaves, students] = await Promise.all([getStoreData('leaves'), getStoreData('students')]);
    students.sort((a, b) => String(a.seqId).localeCompare(String(b.seqId), undefined, { numeric: true }));
    const dl = byId('leave-student-list');
    dl.innerHTML = '';
    students.forEach(st => { const o = document.createElement('option'); o.value = `${st.seqId} - ${st.name}`; dl.appendChild(o); });

    const today = getLocalISODate();
    if (!byId('leave-from').value) byId('leave-from').value = today;
    if (!byId('leave-to').value) byId('leave-to').value = today;

    const filter = byId('leave-filter').value;
    const stMap = new Map(students.map(x => [x.seqId, x]));
    const statusCls = { 'جارية': 'bg-blue-100 text-blue-700', 'قادمة': 'bg-yellow-100 text-yellow-700', 'منتهية': 'bg-gray-100 text-gray-500' };
    const rows = leaves
        .map(l => ({ l, status: l.to < today ? 'منتهية' : (l.from > today ? 'قادمة' : 'جارية') }))
        .filter(x => filter === 'الكل' || x.status === filter)
        .sort((a, b) => b.l.from.localeCompare(a.l.from));

    const tbody = byId('leaves-table-body');
    tbody.innerHTML = '';
    if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="9" class="p-6 text-center text-gray-400">لا توجد إجازات</td></tr>';
        return;
    }
    rows.forEach(({ l, status }) => {
        const st = stMap.get(l.studentId);
        const days = Math.round((parseISO(l.to) - parseISO(l.from)) / 86400000) + 1;
        const tr = document.createElement('tr');
        tr.className = 'hover:bg-gray-50';
        tr.innerHTML = `
            <td class="p-3 font-bold">${l.studentId}</td>
            <td class="p-3">${st ? st.name + ' <span class="text-xs text-gray-400">(' + st.studentClass + ' - ' + st.section + ')</span>' : '<span class="text-gray-400">طالب محذوف</span>'}</td>
            <td class="p-3"><span class="px-2 py-1 rounded text-xs font-bold bg-blue-100 text-blue-700">${escHtml(l.type)}</span></td>
            <td class="p-3">${l.from}</td>
            <td class="p-3">${l.to}</td>
            <td class="p-3 text-center font-bold">${days}</td>
            <td class="p-3"><span class="px-2 py-1 rounded text-xs font-bold ${statusCls[status]}">${status}</span></td>
            <td class="p-3 text-xs text-gray-500">${escHtml(l.notes) || '-'}</td>
            <td class="p-3 text-center"><button onclick="removeLeave(${l.id})" class="bg-red-600 text-white px-2 py-1 rounded text-xs">حذف</button></td>`;
        tbody.appendChild(tr);
    });
}

async function addLeave() {
    const raw = byId('leave-student').value.trim();
    const students = await getStoreData('students');
    const idPart = raw.split(' - ')[0].trim();
    const st = students.find(x => x.seqId === idPart) || students.find(x => x.name === raw);
    if (!st) return alert('يرجى اختيار طالب من القائمة (اكتب الاسم أو الرقم ثم اخترْه).');
    let from = byId('leave-from').value, to = byId('leave-to').value;
    if (!from || !to) return alert('يرجى تحديد تاريخ بداية ونهاية الإجازة.');
    if (from > to) [from, to] = [to, from];
    await saveStoreData('leaves', {
        studentId: st.seqId, from, to,
        type: byId('leave-type').value,
        notes: byId('leave-notes').value.trim(),
        createdAt: new Date().toISOString()
    });
    byId('leave-student').value = '';
    byId('leave-notes').value = '';
    await loadLeaves();
    loadStudents();
    alert(`تم تسجيل إجازة للطالب (${st.name}) من ${from} إلى ${to}`);
}

async function removeLeave(id) {
    if (!await appConfirm('هل تريد حذف هذه الإجازة؟')) return;
    await deleteStoreData('leaves', id);
    await loadLeaves();
    loadStudents();
}

async function openLeaveForStudent(seqId) {
    const students = await getStoreData('students');
    const st = students.find(x => x.seqId === seqId);
    switchTab('tab-leaves');
    await loadLeaves();
    if (st) byId('leave-student').value = `${st.seqId} - ${st.name}`;
    byId('leave-from').focus();
}

// --- shared helpers ---
const byId = (id) => document.getElementById(id);
const DEFAULT_LABELS = {
    studentName: 'الاسم', seqId: 'الرقم', classSection: 'الصف والشعبة', dobYear: 'سنة التولد',
    parentPhone: 'هاتف ولي الأمر', studentPhone: 'هاتف الطالب', academicYear: 'العام الدراسي',
    motherName: 'اسم الأم', issueDate: 'تاريخ الإصدار', expiryDate: 'تاريخ الانتهاء'
};
const LABELED_TYPES = Object.keys(DEFAULT_LABELS);
const DEFAULT_SUBJECTS = ['رياضيات', 'اللغة العربية', 'اللغة الإنجليزية', 'العلوم', 'الفيزياء', 'الكيمياء', 'الأحياء', 'الاجتماعيات', 'التربية الإسلامية', 'الحاسوب', 'التربية الفنية', 'التربية الرياضية'];
const LESSON_NAMES = ['الدرس الأول', 'الدرس الثاني', 'الدرس الثالث', 'الدرس الرابع', 'الدرس الخامس', 'الدرس السادس'];
const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function formatDateSlash(d) { return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`; }
function resolveCardDate(el) {
    if (el.dateValue) return el.dateValue.replace(/-/g, '/');
    const now = new Date();
    if (el.type === 'issueDate') return formatDateSlash(now);
    const e = new Date(now); e.setFullYear(e.getFullYear() + 1);
    return formatDateSlash(e);
}

function parseSubjects(text) {
    return [...new Set(text.split(/[\n,،]+/).map(x => x.trim()).filter(Boolean))];
}
async function getSubjects() {
    const st = await getStoreData('settings');
    const v = st.find(x => x.key === 'subjects')?.value;
    return (Array.isArray(v) && v.length) ? v : DEFAULT_SUBJECTS;
}
async function populateSubjectSelects() {
    const subs = await getSubjects();
    const scan = byId('scan-subject');
    const prevScan = scan.value;
    scan.innerHTML = '';
    subs.forEach(n => { const o = document.createElement('option'); o.value = n; o.textContent = n; scan.appendChild(o); });
    if (subs.includes(prevScan)) scan.value = prevScan;
    applyTeacherSubjectRestriction();

    const rp = byId('report-subject');
    const prevRp = rp.value || 'الكل';
    rp.innerHTML = '';
    const all = document.createElement('option'); all.value = 'الكل'; all.textContent = 'الكل'; rp.appendChild(all);
    subs.forEach(n => { const o = document.createElement('option'); o.value = n; o.textContent = n; rp.appendChild(o); });
    rp.value = (prevRp === 'الكل' || subs.includes(prevRp)) ? prevRp : 'الكل';
}
