function pad2(n) { return String(n).padStart(2, '0'); }
function isoFromUTC(d) { return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`; }
function parseISO(str) { const [y, m, d] = str.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
function addDaysISO(iso, n) { const d = parseISO(iso); d.setUTCDate(d.getUTCDate() + n); return isoFromUTC(d); }

async function getWeekendDays() {
    const settings = await getStoreData('settings');
    const v = settings.find(x => x.key === 'weekendDays')?.value;
    return Array.isArray(v) ? v : [5, 6];
}

function getReportRange() {
    const period = document.getElementById('report-period')?.value || 'day';
    const today = getLocalISODate();
    let from = today;
    let to = today;

    if (period === 'custom') {
        from = document.getElementById('report-from').value;
        to = document.getElementById('report-to').value;
        if (!from || !to) return null;
        if (from > to) [from, to] = [to, from];
    } else {
        const d = parseISO(today);
        if (period === 'week') {
            // يبدأ الأسبوع يوم الأحد.
            from = addDaysISO(today, -d.getUTCDay());
        } else if (period === 'month') {
            from = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-01`;
        } else if (period === 'year') {
            from = `${d.getUTCFullYear()}-01-01`;
        }
    }

    // لا نعرض تواريخ مستقبلية في التقارير.
    if (to > today) to = today;
    if (from > today) from = today;
    return { start: from, end: to };
}

function toggleReportPeriod() {
    const custom = document.getElementById('report-period').value === 'custom';
    document.getElementById('report-custom-box').classList.toggle('hidden', !custom);
    if (!custom) {
        const range = getReportRange();
        if (range) {
            document.getElementById('report-from').value = range.start;
            document.getElementById('report-to').value = range.end;
        }
    }
}

const REPORT_KIND_LABELS = {
    full: 'تقرير شامل', present: 'تقرير الحضور فقط', absent: 'تقرير الغياب فقط',
    daily: 'تقرير يومي تفصيلي', bydate: 'تقرير الأيام (ملخص كل يوم)',
    leaves: 'تقرير الإجازات', lessons: 'تقرير حسب الدروس', subjects: 'تقرير حسب المواد'
};
const B_GREEN = 'bg-green-100 text-green-700', B_RED = 'bg-red-100 text-red-700', B_YELLOW = 'bg-yellow-100 text-yellow-700', B_BLUE = 'bg-blue-100 text-blue-700';
const badge = (t, c) => `<span class="px-2 py-1 rounded text-xs font-bold ${c}">${t}</span>`;
const rTd = (v, cls = '') => `<td class="p-3 ${cls}">${v}</td>`;
const rTr = (cells) => `<tr class="hover:bg-gray-50">${cells.join('')}</tr>`;
const pctText = (p) => p === null ? '-' : p + '%';
function listDates(arr, max = 12) {
    if (arr.length <= max) return arr.join('، ');
    return arr.slice(0, max).join('، ') + ` … و${arr.length - max} أخرى`;
}
function renderReportTable(headers, rows) {
    byId('reports-thead-row').innerHTML = headers.map(h => `<th class="p-3">${h}</th>`).join('');
    byId('reports-table-body').innerHTML = rows.length ? rows.join('') :
        `<tr><td colspan="${headers.length}" class="p-6 text-center text-gray-400">لا توجد بيانات مطابقة للفلاتر المختارة</td></tr>`;
}

async function renderAttendanceReport() {
    const kind = byId('report-kind').value;
    const selectedShift = byId('report-shift').value;
    const classF = byId('report-class').value;
    const sectionF = byId('report-section').value.trim();
    const typeSel = byId('report-type').value;
    const subjectSel = byId('report-subject').value || 'الكل';
    const search = byId('report-search').value.trim().toLowerCase();
    const summary = byId('report-summary');
    const range = getReportRange();

    if (!range) {
        renderReportTable(['—'], []);
        summary.innerText = 'يرجى اختيار التاريخ / الفترة لعرض التقرير.';
        byId('holiday-badge').classList.add('hidden');
        return;
    }

    const [holidays, allStudents, attendanceRecords, weekendDays, settings, leaves] = await Promise.all([
        getStoreData('holidays'), getStoreData('students'), getStoreData('attendance'), getWeekendDays(), getStoreData('settings'), getStoreData('leaves')
    ]);
    const leaveOf = (sid, d) => findLeave(leaves, sid, d);
    const onLeave = (sid, d) => !!findLeave(leaves, sid, d);
    const holidayMap = new Map(holidays.map(h => [h.date, h.description]));
    const students = allStudents.filter(st =>
        (classF === 'الكل' || st.studentClass === classF) &&
        (!sectionF || (st.section || '') === sectionF) &&
        (!search || (st.name || '').toLowerCase().includes(search) || String(st.seqId).toLowerCase().includes(search))
    ).sort((a, b) => String(a.seqId).localeCompare(String(b.seqId), undefined, { numeric: true }));
    const idSet = new Set(students.map(st => st.seqId));
    const isDayMode = byId('report-period').value === 'day';
    const today = getLocalISODate();
    byId('holiday-badge').classList.toggle('hidden', !(isDayMode && holidayMap.has(range.start)));

    // أيام الدوام المحتسبة
    let effStart = range.start, effEnd = range.end;
    // لا نغيّر بداية الفترة التي اختارها المستخدم؛ نمنع فقط احتساب الأيام المستقبلية.
    if (effEnd > today) effEnd = today;
    const schoolDays = [];
    for (let d = effStart; effStart <= effEnd && d <= effEnd; d = addDaysISO(d, 1)) {
        if (holidayMap.has(d)) continue;
        if (weekendDays.includes(parseISO(d).getUTCDay())) continue;
        schoolDays.push(d);
    }

    // السجلات
    const rangeRecs = attendanceRecords.filter(r => r.status !== 'ملغى' && idSet.has(r.studentId) && r.date >= range.start && r.date <= range.end &&
        (selectedShift === 'الكل' || r.shift === selectedShift));
    const lessonKind = (kind === 'lessons' || kind === 'subjects');
    const matches = (r) => {
        if (lessonKind) return r.type === 'lesson' && (!LESSON_NAMES.includes(typeSel) || r.lesson === typeSel);
        if (typeSel === 'daily') return r.type === 'daily';
        if (typeSel === 'alllessons') return r.type === 'lesson';
        return r.type === 'lesson' && r.lesson === typeSel;
    };
    const recs = rangeRecs.filter(r => matches(r) && (subjectSel === 'الكل' || r.subject === subjectSel));

    const recsByStudent = new Map(), allByStudent = new Map();
    recs.forEach(r => { if (!recsByStudent.has(r.studentId)) recsByStudent.set(r.studentId, []); recsByStudent.get(r.studentId).push(r); });
    rangeRecs.forEach(r => { if (!allByStudent.has(r.studentId)) allByStudent.set(r.studentId, []); allByStudent.get(r.studentId).push(r); });

    const stat = new Map();
    let totalPresent = 0, totalAbsent = 0, totalLeave = 0;
    students.forEach(st => {
        const rs = recsByStudent.get(st.seqId) || [];
        const pd = new Set(rs.map(r => r.date));
        const absentDates = schoolDays.filter(d => !pd.has(d) && !onLeave(st.seqId, d));
        const leaveDays = schoolDays.filter(d => !pd.has(d) && onLeave(st.seqId, d)).length;
        const denom = pd.size + absentDates.length;
        stat.set(st.seqId, { presentDays: pd.size, absentDays: absentDates.length, leaveDays, absentDates, pct: denom ? Math.round(pd.size / denom * 100) : null });
        totalPresent += pd.size; totalAbsent += absentDates.length; totalLeave += leaveDays;
    });

    summary.innerHTML = `<b>${REPORT_KIND_LABELS[kind]}</b> &nbsp;|&nbsp; الفترة: <b>${range.start}</b> إلى <b>${range.end}</b> &nbsp;|&nbsp; أيام الدوام المحتسبة: <b>${schoolDays.length}</b> &nbsp;|&nbsp; عدد الطلاب: <b>${students.length}</b> &nbsp;|&nbsp; مجموع أيام الحضور: <b class="text-green-700">${totalPresent}</b> &nbsp;|&nbsp; مجموع أيام الغياب: <b class="text-red-700">${totalAbsent}</b> &nbsp;|&nbsp; مجموع أيام الإجازة: <b class="text-blue-700">${totalLeave}</b>`;

    if (kind === 'full') {
        const rows = students.map(st => {
            const x = stat.get(st.seqId);
            const mine = allByStudent.get(st.seqId) || [];
            const lessonCount = mine.filter(r => r.type === 'lesson').length;
            const last = mine.length ? mine.map(r => r.date).sort().slice(-1)[0] : '-';
            return rTr([
                rTd(st.seqId, 'font-bold'), rTd(st.name), rTd(`${st.studentClass} - ${st.section}`),
                rTd(badge(x.presentDays, B_GREEN), 'text-center'), rTd(badge(x.absentDays, B_RED), 'text-center'), rTd(badge(x.leaveDays, B_BLUE), 'text-center'),
                rTd(lessonCount, 'text-center'), rTd(last, 'text-xs text-gray-500')
            ]);
        });
        renderReportTable(['التسلسل', 'اسم الطالب', 'الصف والشعبة', 'أيام الحضور', 'أيام الغياب', 'أيام الإجازة', 'تسجيلات الدروس', 'آخر حضور'], rows);
    }
    else if (kind === 'present') {
        const rows = students.filter(st => stat.get(st.seqId).presentDays > 0).map(st => {
            const x = stat.get(st.seqId);
            const rs = (recsByStudent.get(st.seqId) || []).slice().sort((a, b) => a.date.localeCompare(b.date));
            const lastR = rs[rs.length - 1];
            return rTr([
                rTd(st.seqId, 'font-bold'), rTd(st.name), rTd(`${st.studentClass} - ${st.section}`),
                rTd(badge(x.presentDays, B_GREEN), 'text-center'),
                rTd(`${lastR.date} - ${lastR.timestamp || ''}`, 'text-xs text-gray-500')
            ]);
        });
        renderReportTable(['التسلسل', 'اسم الطالب', 'الصف والشعبة', 'أيام الحضور', 'آخر تسجيل حضور'], rows);
    }
    else if (kind === 'absent') {
        const rows = students.filter(st => stat.get(st.seqId).absentDays > 0).map(st => {
            const x = stat.get(st.seqId);
            return rTr([
                rTd(st.seqId, 'font-bold'), rTd(st.name), rTd(`${st.studentClass} - ${st.section}`),
                rTd(badge(x.absentDays, B_RED), 'text-center'), rTd(listDates(x.absentDates), 'text-xs text-gray-500')
            ]);
        });
        renderReportTable(['التسلسل', 'اسم الطالب', 'الصف والشعبة', 'أيام الغياب', 'تواريخ الغياب'], rows);
    }
    else if (kind === 'daily') {
        const dateSet = new Set(isDayMode ? [range.start] : schoolDays);
        if (!isDayMode) recs.forEach(r => dateSet.add(r.date));
        const dates = [...dateSet].sort();
        const recMap = new Map();
        recs.forEach(r => { const k = r.studentId + '|' + r.date; if (!recMap.has(k)) recMap.set(k, []); recMap.get(k).push(r); });
        const rows = []; let truncated = false;
        outer: for (const d of dates) {
            const dayName = WEEKDAYS_AR[parseISO(d).getUTCDay()];
            for (const st of students) {
                if (rows.length >= 3000) { truncated = true; break outer; }
                const rs = recMap.get(st.seqId + '|' + d) || [];
                const base = [rTd(d, 'font-bold'), rTd(dayName), rTd(st.seqId), rTd(st.name), rTd(`${st.studentClass} - ${st.section}`)];
                if (rs.length) {
                    rs.forEach(r => rows.push(rTr([...base, rTd(badge('حاضر', B_GREEN)), rTd(r.shift || '-'),
                        rTd(r.type === 'lesson' ? `${r.lesson}${r.subject ? ' - ' + r.subject : ''}` : 'يومي'), rTd(r.timestamp || '-', 'text-xs text-gray-500')])));
                } else {
                    let stt = badge('غائب', B_RED);
                    if (holidayMap.has(d)) stt = badge('عطلة: ' + holidayMap.get(d), B_YELLOW);
                    else if (weekendDays.includes(parseISO(d).getUTCDay())) stt = badge('عطلة أسبوعية', B_YELLOW);
                    else if (onLeave(st.seqId, d)) stt = badge('إجازة: ' + leaveOf(st.seqId, d).type, B_BLUE);
                    rows.push(rTr([...base, rTd(stt), rTd('-'), rTd('-'), rTd('-')]));
                }
            }
        }
        renderReportTable(['التاريخ', 'اليوم', 'التسلسل', 'اسم الطالب', 'الصف والشعبة', 'الحالة', 'نوع الدوام', 'الدرس / المادة', 'وقت التسجيل'], rows);
        if (truncated) summary.innerHTML += ' &nbsp;|&nbsp; <b class="text-amber-700">⚠️ عُرض أول 3000 سجل فقط، ضيّق الفترة أو الفلاتر.</b>';
    }
    else if (kind === 'leaves') {
        const stMap = new Map(students.map(x => [x.seqId, x]));
        const rows = leaves.filter(l => idSet.has(l.studentId) && l.to >= range.start && l.from <= range.end)
            .sort((a, b) => a.from.localeCompare(b.from))
            .map(l => {
                const st = stMap.get(l.studentId);
                const days = schoolDays.filter(d => d >= l.from && d <= l.to).length;
                return rTr([rTd(st.seqId, 'font-bold'), rTd(st.name), rTd(`${st.studentClass} - ${st.section}`),
                    rTd(badge(l.type, B_BLUE)), rTd(l.from), rTd(l.to), rTd(days, 'text-center font-bold'), rTd(escHtml(l.notes) || '-', 'text-xs text-gray-500')]);
            });
        renderReportTable(['التسلسل', 'اسم الطالب', 'الصف والشعبة', 'نوع الإجازة', 'من', 'إلى', 'أيام الدوام ضمن الفترة', 'ملاحظات'], rows);
    }
    else if (kind === 'bydate') {
        const presentByDate = new Map();
        recs.forEach(r => { if (!presentByDate.has(r.date)) presentByDate.set(r.date, new Set()); presentByDate.get(r.date).add(r.studentId); });
        const rows = [];
        for (let d = effStart; d <= effEnd && rows.length < 400; d = addDaysISO(d, 1)) {
            const dow = parseISO(d).getUTCDay();
            const pc = (presentByDate.get(d) || new Set()).size;
            let dayType, cls, abs, leaveCount = '-';
            if (holidayMap.has(d)) { dayType = 'عطلة: ' + holidayMap.get(d); cls = B_YELLOW; abs = '-'; }
            else if (weekendDays.includes(dow)) { dayType = 'عطلة أسبوعية'; cls = B_YELLOW; abs = '-'; }
            else {
                dayType = 'يوم دوام'; cls = B_GREEN;
                const presentSet = presentByDate.get(d) || new Set();
                leaveCount = students.filter(st => !presentSet.has(st.seqId) && onLeave(st.seqId, d)).length;
                abs = Math.max(0, students.length - pc - leaveCount);
            }
            const base = students.length - (typeof leaveCount === 'number' ? leaveCount : 0);
            
            rows.push(rTr([rTd(d, 'font-bold'), rTd(WEEKDAYS_AR[dow]), rTd(badge(dayType, cls)),
                rTd(badge(pc, B_GREEN), 'text-center'), rTd(typeof abs === 'number' ? badge(abs, B_RED) : '-', 'text-center'), rTd(typeof leaveCount === 'number' ? badge(leaveCount, B_BLUE) : '-', 'text-center')]));
        }
        renderReportTable(['التاريخ', 'اليوم', 'نوع اليوم', 'عدد الحاضرين', 'عدد الغائبين', 'في إجازة'], rows);
    }
    else if (kind === 'lessons') {
        const cnt = new Map(); // studentId|lesson -> Set(dates)
        recs.forEach(r => { const k = r.studentId + '|' + r.lesson; if (!cnt.has(k)) cnt.set(k, new Set()); cnt.get(k).add(r.date); });
        const totals = LESSON_NAMES.map(() => 0); let grand = 0;
        const rows = students.map(st => {
            let sum = 0;
            const cells = LESSON_NAMES.map((L, i) => {
                const n = (cnt.get(st.seqId + '|' + L) || new Set()).size; sum += n; totals[i] += n;
                return rTd(n ? (isDayMode ? '✓' : n) : '—', 'text-center ' + (n ? 'text-green-700 font-bold' : 'text-gray-300'));
            });
            grand += sum;
            return rTr([rTd(st.seqId, 'font-bold'), rTd(st.name), rTd(`${st.studentClass} - ${st.section}`), ...cells, rTd(sum, 'text-center font-bold')]);
        });
        if (rows.length) rows.push(`<tr class="bg-gray-100 font-bold"><td class="p-3" colspan="3">الإجمالي</td>${totals.map(t => rTd(t, 'text-center')).join('')}${rTd(grand, 'text-center')}</tr>`);
        renderReportTable(['التسلسل', 'اسم الطالب', 'الصف والشعبة', ...LESSON_NAMES, 'الإجمالي'], rows);
    }
    else if (kind === 'subjects') {
        const known = settings.find(x => x.key === 'subjects')?.value;
        const subs = [...((Array.isArray(known) && known.length) ? known : DEFAULT_SUBJECTS)];
        recs.forEach(r => { const sb = r.subject || ''; if (!subs.includes(sb)) subs.push(sb); });
        const shown = subs.filter(sb => subjectSel === 'الكل' || sb === subjectSel);
        const cnt = new Map();
        recs.forEach(r => { const k = r.studentId + '|' + (r.subject || ''); if (!cnt.has(k)) cnt.set(k, new Set()); cnt.get(k).add(r.date + '|' + r.lesson); });
        const totals = shown.map(() => 0); let grand = 0;
        const rows = students.map(st => {
            let sum = 0;
            const cells = shown.map((sb, i) => {
                const n = (cnt.get(st.seqId + '|' + sb) || new Set()).size; sum += n; totals[i] += n;
                return rTd(n || '—', 'text-center ' + (n ? 'text-green-700 font-bold' : 'text-gray-300'));
            });
            grand += sum;
            return rTr([rTd(st.seqId, 'font-bold'), rTd(st.name), rTd(`${st.studentClass} - ${st.section}`), ...cells, rTd(sum, 'text-center font-bold')]);
        });
        if (rows.length) rows.push(`<tr class="bg-gray-100 font-bold"><td class="p-3" colspan="3">الإجمالي</td>${totals.map(t => rTd(t, 'text-center')).join('')}${rTd(grand, 'text-center')}</tr>`);
        renderReportTable(['التسلسل', 'اسم الطالب', 'الصف والشعبة', ...shown.map(sb => sb || '(بدون مادة)'), 'الإجمالي'], rows);
    }
}

async function printReport() {
    const settings = await getStoreData('settings');
    const schoolName = settings.find(x => x.key === 'schoolName')?.value || 'المدرسة';
    const wrap = byId('print-cards-wrapper');
    wrap.innerHTML = '';
    const box = document.createElement('div');
    box.style.cssText = 'width:100%;direction:rtl;background:#fff;color:#000;font-family:Tajawal,sans-serif;padding:8px;';
    box.innerHTML = `<h2 style="font-size:18px;font-weight:bold;margin-bottom:4px">${schoolName} — ${REPORT_KIND_LABELS[byId('report-kind').value]}</h2>
        <div style="font-size:12px;margin-bottom:8px">${byId('report-summary').innerText}</div>`;
    const t = byId('report-table').cloneNode(true);
    t.removeAttribute('id');
    t.style.cssText = 'width:100%;border-collapse:collapse;font-size:11px;';
    t.querySelectorAll('th,td').forEach(c => { c.style.border = '1px solid #888'; c.style.padding = '4px 6px'; });
    box.appendChild(t);
    wrap.appendChild(box);
    byId('print-output-container').classList.remove('hidden');
    setTimeout(() => { showPrintPreview(); }, 400);
}

function exportReportCSV() {
    const esc = (v) => '"' + String(v).replace(/\s+/g, ' ').trim().replace(/"/g, '""') + '"';
    const lines = [];
    lines.push([...document.querySelectorAll('#reports-thead-row th')].map(th => esc(th.innerText)).join(','));
    document.querySelectorAll('#reports-table-body tr').forEach(tr => {
        lines.push([...tr.querySelectorAll('td')].map(td => esc(td.innerText)).join(','));
    });
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `تقرير_${byId('report-kind').value}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Students & Settings Management
let editingSeqId = null;
