// =====================================================================
//  تقرير الدروس (للمدرس، وللمدير عن أي مدرس)
// =====================================================================
async function getReportTeacher() {
    if (isTeacher()) return currentUser;
    if (!isAdmin()) return null;
    const un = byId('trep-teacher').value;
    if (!un) return null;
    return (await getStoreData('users')).find(u => u.username === un) || null;
}

function trepRange() {
    const period = byId('trep-period').value;
    const today = getLocalISODate();
    let from = today, to = today;
    if (period === 'custom') {
from = byId('trep-from').value; to = byId('trep-to').value;
if (!from || !to) return null;
if (from > to) [from, to] = [to, from];
    } else {
const d = parseISO(today);
if (period === 'week') from = addDaysISO(today, -d.getUTCDay());
else if (period === 'month') from = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-01`;
else if (period === 'year') from = `${d.getUTCFullYear()}-01-01`;
    }
    return { start: from, end: to };
}

function trepPeriodChanged() {
    const custom = byId('trep-period').value === 'custom';
    byId('trep-custom-box').classList.toggle('hidden', !custom);
    if (!custom) { const r = trepRange(); if (r) { byId('trep-from').value = r.start; byId('trep-to').value = r.end; } }
    renderTeacherReport();
}

async function trepPopulateFilters() {
    const teacher = await getReportTeacher();
    const students = teacher ? (await getStoreData('students')).filter(s => userCovers(teacher, s)) : [];
    const clsSel = byId('trep-class'), secSel = byId('trep-section'), subSel = byId('trep-subject');
    const prevC = clsSel.value || 'الكل', prevS = secSel.value || 'الكل', prevSub = subSel.value || 'الكل';
    const classes = [...new Set(students.map(s => (s.studentClass || '').trim()).filter(Boolean))].sort((a, b) => clsIdx(a) - clsIdx(b));
    clsSel.innerHTML = '<option value="الكل">كل الصفوف</option>' + classes.map(c => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
    clsSel.value = classes.includes(prevC) ? prevC : 'الكل';
    const secs = [...new Set(students.filter(s => clsSel.value === 'الكل' || (s.studentClass || '').trim() === clsSel.value).map(s => (s.section || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
    secSel.innerHTML = '<option value="الكل">كل الشعب</option>' + secs.map(c => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
    secSel.value = secs.includes(prevS) ? prevS : 'الكل';
    const subs = await getSubjects();
    subSel.innerHTML = '<option value="الكل">كل المواد</option>' + subs.map(s => `<option value="${escHtml(s)}">${escHtml(s)}</option>`).join('');
    subSel.value = subs.includes(prevSub) ? prevSub : 'الكل';
}

async function trepClassChanged() { byId('trep-section').value = 'الكل'; await trepPopulateFilters(); renderTeacherReport(); }
async function trepTeacherChanged() { byId('trep-class').value = 'الكل'; byId('trep-section').value = 'الكل'; await trepPopulateFilters(); renderTeacherReport(); }

async function initTeacherReportTab() {
    const isA = isAdmin();
    byId('trep-teacher-box').classList.toggle('hidden', !isA);
    byId('trep-title').textContent = isA ? 'تقارير المدرسين (حضور الدروس)' : 'تقرير حضور دروسي';
    if (isA) {
const teachers = (await getStoreData('users')).filter(u => u.role === 'teacher').sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
const sel = byId('trep-teacher'), prev = sel.value;
sel.innerHTML = teachers.map(u => `<option value="${escHtml(u.username)}">${escHtml(u.name)}${u.subject ? ' — ' + escHtml(u.subject) : ''}</option>`).join('');
if (teachers.some(u => u.username === prev)) sel.value = prev;
    }
    if (!byId('trep-from').value) {
byId('trep-period').value = 'month';
const r = trepRange(); byId('trep-from').value = r.start; byId('trep-to').value = r.end;
    }
    byId('trep-custom-box').classList.toggle('hidden', byId('trep-period').value !== 'custom');
    await trepPopulateFilters();
    await renderTeacherReport();
}

const TREP_DETAIL_HEAD = ['ت', 'التاريخ', 'اليوم', 'الاسم', 'الصف', 'الشعبة', 'الدرس / المادة', 'الحضور', 'الغياب', 'إجمالي الحضور', 'إجمالي الغياب'];
const TREP_SUMMARY_HEAD = ['ت', 'الاسم', 'الصف', 'الشعبة', 'إجمالي الحضور', 'إجمالي الغياب', 'نسبة الحضور'];

// يبني نموذج التقرير مرة واحدة ويستعمله العرض والطباعة والتصدير
async function buildTeacherReport() {
    const teacher = await getReportTeacher();
    if (!teacher) return { error: isAdmin() ? 'لا يوجد مدرس لعرض تقريره. أضف مدرساً من تبويب «المستخدمون».' : 'تعذّر تحديد المستخدم.' };
    const range = trepRange();
    if (!range) return { error: 'يرجى تحديد تاريخ البداية والنهاية.' };
    const clsF = byId('trep-class').value || 'الكل', secF = byId('trep-section').value || 'الكل', subF = byId('trep-subject').value || 'الكل';
    const search = byId('trep-search').value.trim().toLowerCase();
    const mode = byId('trep-mode').value, sortBy = byId('trep-sort').value;
    const [allStudents, att, leaves, settings] = await Promise.all([getStoreData('students'), getStoreData('attendance'), getStoreData('leaves'), getStoreData('settings')]);

    const mine = allStudents.filter(st => userCovers(teacher, st));
    const mineById = new Map(mine.map(s => [s.seqId, s]));
    const inFilter = (st) => (clsF === 'الكل' || (st.studentClass || '').trim() === clsF) && (secF === 'الكل' || (st.section || '').trim() === secF);
    const listed = mine.filter(st => inFilter(st) && (!search || (st.name || '').toLowerCase().includes(search) || String(st.seqId).toLowerCase().includes(search)));
    const groups = new Map();
    listed.forEach(st => {
const k = (st.studentClass || '').trim() + '|' + (st.section || '').trim();
if (!groups.has(k)) groups.set(k, []);
groups.get(k).push(st);
    });
    groups.forEach(arr => arr.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar')));

    // الجلسات: كل (تاريخ + درس + مادة + صف + شعبة) سجّل فيها هذا المدرس حضوراً
    const sessions = new Map();
    att.forEach(r => {
if (r.type !== 'lesson' || r.status === 'ملغى' || (r.recordedBy || '') !== teacher.username) return;
if (r.date < range.start || r.date > range.end) return;
if (subF !== 'الكل' && (r.subject || '') !== subF) return;
const st = mineById.get(r.studentId);
if (!st || !inFilter(st)) return;
const cls = (st.studentClass || '').trim(), sec = (st.section || '').trim();
const key = [r.date, r.lesson || '', r.subject || '', cls, sec].join('|');
let s = sessions.get(key);
if (!s) { s = { date: r.date, lesson: r.lesson || '', subject: r.subject || '', cls, sec, present: new Set() }; sessions.set(key, s); }
s.present.add(r.studentId);
    });
    const sessionList = [...sessions.values()].sort((a, b) =>
a.date.localeCompare(b.date) || (LESSON_NAMES.indexOf(a.lesson) - LESSON_NAMES.indexOf(b.lesson)) || clsIdx(a.cls) - clsIdx(b.cls) || a.sec.localeCompare(b.sec, 'ar'));

    const lines = [], tot = new Map();
    const bump = (id, k) => { if (!tot.has(id)) tot.set(id, { p: 0, a: 0, l: 0 }); tot.get(id)[k]++; };
    sessionList.forEach(s => {
(groups.get(s.cls + '|' + s.sec) || []).forEach(st => {
    let status;
    if (s.present.has(st.seqId)) status = 'p';
    else if (findLeave(leaves, st.seqId, s.date)) status = 'l';
    else status = 'a';
    bump(st.seqId, status);
    lines.push({ s, st, status });
});
    });

    const school = settings.find(x => x.key === 'schoolName')?.value || 'المدرسة';
    const secCmp = (a, b) => (a || '').localeCompare(b || '', 'ar');
    let headers, rows, totalRow;
    if (mode === 'summary') {
headers = TREP_SUMMARY_HEAD;
const stu = listed.filter(st => tot.has(st.seqId)).sort((a, b) => clsIdx(a.studentClass) - clsIdx(b.studentClass) || secCmp(a.section, b.section) || secCmp(a.name, b.name));
let sp = 0, sa = 0;
rows = stu.map((st, i) => {
    const t = tot.get(st.seqId); sp += t.p; sa += t.a;
    return [{ v: i + 1 }, { v: st.name, c: 'nm' }, { v: (st.studentClass || '').trim() }, { v: (st.section || '').trim() }, { v: t.p, c: 'p' }, { v: t.a, c: 'a' }, { v: (t.p + t.a) ? Math.round(t.p / (t.p + t.a) * 100) + '%' : '-' }];
});
totalRow = [{ v: '' }, { v: 'المجموع', c: 'nm' }, { v: '' }, { v: '' }, { v: sp, c: 'p' }, { v: sa, c: 'a' }, { v: '' }];
    } else {
headers = TREP_DETAIL_HEAD;
if (sortBy === 'student') {
    lines.sort((x, y) => clsIdx(x.st.studentClass) - clsIdx(y.st.studentClass) || secCmp(x.st.section, y.st.section) || secCmp(x.st.name, y.st.name) || x.s.date.localeCompare(y.s.date));
}
let sp = 0, sa = 0;
rows = lines.map((ln, i) => {
    const t = tot.get(ln.st.seqId);
    if (ln.status === 'p') sp++; else if (ln.status === 'a') sa++;
    return [
        { v: i + 1 }, { v: ln.s.date }, { v: WEEKDAYS_AR[parseISO(ln.s.date).getUTCDay()] },
        { v: ln.st.name, c: 'nm' }, { v: ln.s.cls }, { v: ln.s.sec },
        { v: ln.s.lesson + (ln.s.subject ? ' - ' + ln.s.subject : '') },
        { v: ln.status === 'p' ? '✓' : '', c: 'p' },
        { v: ln.status === 'a' ? '✓' : (ln.status === 'l' ? 'إجازة' : ''), c: ln.status === 'l' ? 'l' : 'a' },
        { v: t.p, c: 'p' }, { v: t.a, c: 'a' }
    ];
});
totalRow = [{ v: '' }, { v: '' }, { v: '' }, { v: 'المجموع', c: 'nm' }, { v: '' }, { v: '' }, { v: '' }, { v: sp, c: 'p' }, { v: sa, c: 'a' }, { v: '' }, { v: '' }];
    }
    if (rows.length) rows.push(totalRow.map(c => Object.assign({}, c, { total: true })));

    const filterText = [clsF !== 'الكل' ? 'الصف: ' + clsF : '', secF !== 'الكل' ? 'الشعبة: ' + secF : '', subF !== 'الكل' ? 'المادة: ' + subF : ''].filter(Boolean).join(' | ');
    return {
teacher, range, headers, rows, school, mode, filterText,
sessionsCount: sessionList.length,
studentsCount: new Set(lines.map(l => l.st.seqId)).size,
title: mode === 'summary' ? 'ملخص حضور الدروس' : 'تقرير حضور الدروس'
    };
}

function trepTableHTML(m) {
    const th = m.headers.map(h => `<th>${h}</th>`).join('');
    const tb = m.rows.map(r => `<tr${r[0].total ? ' class="trep-total"' : ''}>${r.map(c => `<td${c.c ? ` class="${c.c}"` : ''}>${escHtml(String(c.v))}</td>`).join('')}</tr>`).join('');
    return `<table class="trep-t" dir="rtl"><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table>`;
}

async function renderTeacherReport() {
    const sum = byId('trep-summary'), wrap = byId('trep-table-wrap');
    const m = await buildTeacherReport();
    if (m.error) { sum.textContent = m.error; wrap.innerHTML = ''; return; }
    sum.innerHTML = `<b>${escHtml(m.title)}</b> &nbsp;|&nbsp; المدرس: <b>${escHtml(m.teacher.name)}</b>${m.teacher.subject ? ' (' + escHtml(m.teacher.subject) + ')' : ''} &nbsp;|&nbsp; الفترة: <b>${m.range.start}</b> إلى <b>${m.range.end}</b>${m.filterText ? ' &nbsp;|&nbsp; ' + escHtml(m.filterText) : ''} &nbsp;|&nbsp; عدد الدروس المسجلة: <b>${m.sessionsCount}</b> &nbsp;|&nbsp; عدد الطلاب: <b>${m.studentsCount}</b>`;
    wrap.innerHTML = m.rows.length ? trepTableHTML(m) : '<p class="p-6 text-center text-gray-400">لا توجد دروس مسجّلة ضمن الفترة والفلاتر المختارة</p>';
}

// ---------- الطباعة / PDF ----------
async function printTeacherReport() {
    const m = await buildTeacherReport();
    if (m.error) return alert(m.error);
    if (!m.rows.length) return alert('لا توجد بيانات للطباعة ضمن الفلاتر المختارة.');
    const orient = byId('trep-orient').value === 'landscape' ? 'landscape' : 'portrait';
    const marginMm = 6;
    const contentMm = (orient === 'portrait' ? 210 : 297) - marginMm * 2;

    const styleEl = document.createElement('style');
    styleEl.id = 'trep-print-style';
    styleEl.textContent = `
@page { size: A4 ${orient}; margin: ${marginMm}mm ${marginMm}mm 9mm ${marginMm}mm; @bottom-center { content: counter(page) " / " counter(pages); font-size: 8px; } }
#trep-print-box { font-family: Tajawal, Arial, sans-serif; color: #000; background: #fff; direction: rtl; }
#trep-print-box .trep-t { width: 100%; border-collapse: collapse; table-layout: auto; }
#trep-print-box .trep-t th, #trep-print-box .trep-t td { white-space: nowrap !important; padding: 1px 4px !important; line-height: 1.2; border: 1px solid #555; text-align: center; font-size: inherit; }
#trep-print-box .trep-t td.nm { text-align: right; }
#trep-print-box .trep-t thead { display: table-header-group; }
#trep-print-box .trep-t tr { page-break-inside: avoid; break-inside: avoid; }
#trep-print-box .trep-t th { background: #d9dee7 !important; font-weight: 800; }
#trep-print-box .trep-t tbody tr:nth-child(even) td { background: #f1f3f6 !important; }
#trep-print-box .trep-t td.p { color: #166534; font-weight: 700; }
#trep-print-box .trep-t td.a { color: #b91c1c; font-weight: 700; }
#trep-print-box .trep-t td.l { color: #1d4ed8; font-weight: 700; }
#trep-print-box .trep-t tr.trep-total td { background: #d9dee7 !important; font-weight: 800; border-top: 2px solid #000; }
    `;
    document.head.appendChild(styleEl);

    const wrap = byId('print-cards-wrapper');
    const prevClass = wrap.className;
    wrap.className = 'block';
    wrap.innerHTML = '';
    const box = document.createElement('div');
    box.id = 'trep-print-box';
    box.style.cssText = `width:${contentMm}mm;margin:0 auto;`;
    const meta = [`المدرس: <b>${escHtml(m.teacher.name)}</b>`, m.teacher.subject ? `المادة: <b>${escHtml(m.teacher.subject)}</b>` : '',
`الفترة: <b>${m.range.start}</b> إلى <b>${m.range.end}</b>`, m.filterText ? escHtml(m.filterText) : '',
`الدروس: <b>${m.sessionsCount}</b>`, `الطلاب: <b>${m.studentsCount}</b>`].filter(Boolean).join(' &nbsp;•&nbsp; ');
    box.innerHTML = `
<div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1.5px solid #000;padding-bottom:2px;margin-bottom:3px;">
    <div style="font-size:13px;font-weight:800;">${escHtml(m.school)} — ${escHtml(m.title)}</div>
    <div style="font-size:9px;">تاريخ الطباعة: ${getLocalISODate()}</div>
</div>
<div style="font-size:9.5px;margin-bottom:3px;">${meta}</div>
${trepTableHTML(m)}`;
    wrap.appendChild(box);
    const cont = byId('print-output-container');
    cont.classList.remove('hidden');

    // ملاءمة الحجم: نبدأ بخط مقروء ونصغّره فقط عند الحاجة ليبقى كل صف في سطر واحد
    const table = box.querySelector('.trep-t');
    let fs = 10.5;
    box.style.fontSize = fs + 'px';
    while (table.offsetWidth > box.clientWidth + 1 && fs > 5.5) { fs -= 0.25; box.style.fontSize = fs + 'px'; }

    setTimeout(() => {
showPrintPreview(() => { cont.classList.add('hidden'); wrap.className = prevClass; wrap.innerHTML = ''; styleEl.remove(); });
    }, 350);
}

// ---------- التصدير إلى Excel ----------
async function exportTeacherReportExcel() {
    const m = await buildTeacherReport();
    if (m.error) return alert(m.error);
    if (!m.rows.length) return alert('لا توجد بيانات للتصدير ضمن الفلاتر المختارة.');
    const metaLine = `المدرس: ${m.teacher.name}${m.teacher.subject ? ' (' + m.teacher.subject + ')' : ''} | الفترة: ${m.range.start} إلى ${m.range.end}${m.filterText ? ' | ' + m.filterText : ''}`;
    const aoa = [[`${m.school} — ${m.title}`], [metaLine], [], m.headers, ...m.rows.map(r => r.map(c => c.v))];
    const safe = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '_').trim();
    const fname = `${safe(m.title)}_${safe(m.teacher.name)}_${m.range.start}_${m.range.end}`;

    if (window.XLSX) {
const ws = XLSX.utils.aoa_to_sheet(aoa);
const widthsDetail = [5, 12, 10, 30, 18, 8, 22, 9, 9, 13, 13];
const widthsSummary = [5, 32, 18, 8, 13, 13, 13];
ws['!cols'] = (m.mode === 'summary' ? widthsSummary : widthsDetail).map(w => ({ wch: w }));
ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: m.headers.length - 1 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: m.headers.length - 1 } }];
const wb = XLSX.utils.book_new();
wb.Workbook = { Views: [{ RTL: true }] };
XLSX.utils.book_append_sheet(wb, ws, 'التقرير');
XLSX.writeFile(wb, fname + '.xlsx');
return;
    }
    // احتياطي بدون إنترنت: ملف Excel بصيغة جدول HTML
    const esc = (v) => escHtml(String(v));
    const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"></head><body dir="rtl"><table border="1" dir="rtl">` +
aoa.map((r, i) => `<tr>${r.map(c => (i === 3 ? `<th style="background:#d9dee7">${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join('')}</tr>`).join('') + `</table></body></html>`;
    const blob = new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fname + '.xls';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
