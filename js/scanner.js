// --- ATTENDANCE & OTHER FUNCTIONS ---
function toggleLessonSelect() {
    const scanType = document.getElementById('scan-type').value;
    const isLesson = scanType === 'lesson';
    ['lesson-select-container','subject-select-container','lesson-class-container','lesson-section-container'].forEach(id => {
        document.getElementById(id).classList.toggle('hidden', !isLesson);
    });
    if (isLesson) refreshLessonClassOptions();
}

async function refreshLessonClassOptions() {
    const students = scopeStudents(await getStoreData('students'));
    const select = document.getElementById('scan-class');
    const previous = select.value || 'الكل';
    const classes = [...new Set(students.map(st => (st.studentClass || '').trim()).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'ar'));
    select.innerHTML = `<option value="الكل">${isAdmin() ? 'كل الصفوف' : 'كل صفوفي'}</option>` + classes.map(c => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
    select.value = classes.includes(previous) ? previous : 'الكل';
    await refreshLessonSectionOptions();
}

async function refreshLessonSectionOptions() {
    const students = scopeStudents(await getStoreData('students'));
    const selectedClass = document.getElementById('scan-class').value || 'الكل';
    const select = document.getElementById('scan-section');
    const previous = select.value || 'الكل';
    const sections = [...new Set(students.filter(st => selectedClass === 'الكل' || (st.studentClass || '').trim() === selectedClass).map(st => (st.section || '').trim()).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'ar'));
    select.innerHTML = `<option value="الكل">${isAdmin() ? 'كل الشعب' : 'كل شعبي'}</option>` + sections.map(c => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
    select.value = sections.includes(previous) ? previous : 'الكل';
}

let attendanceQrScanner = null;
let attendanceCameraRunning = false;
let attendanceCameraStarting = false;

function updateCameraButton(message) {
    const btn = document.getElementById('camera-toggle-btn');
    const status = document.getElementById('camera-status');
    if (btn) {
        btn.textContent = attendanceCameraRunning ? '⏹ إيقاف الكاميرا' : '📷 تشغيل الكاميرا';
        btn.className = attendanceCameraRunning
            ? 'bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg px-5 py-2.5 shadow-sm'
            : 'bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg px-5 py-2.5 shadow-sm';
        btn.disabled = attendanceCameraStarting;
        if (attendanceCameraStarting) btn.textContent = '⏳ جارٍ تشغيل الكاميرا...';
    }
    if (status) status.textContent = message || (attendanceCameraRunning
        ? 'الكاميرا تعمل الآن؛ وجّهها نحو رمز QR الخاص بالطالب.'
        : 'الكاميرا متوقفة. اضغط تشغيل الكاميرا لبدء مسح QR.');
}

async function toggleAttendanceCamera() {
    if (attendanceCameraStarting) return;
    if (attendanceCameraRunning) {
        try {
            await attendanceQrScanner.stop();
            attendanceCameraRunning = false;
            updateCameraButton('تم إيقاف الكاميرا.');
        } catch (err) {
            updateCameraButton('تعذّر إيقاف الكاميرا بشكل طبيعي. أعد تحميل الصفحة إذا بقيت تعمل.');
        }
        return;
    }

    if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
        updateCameraButton('قد يمنع المتصفح تشغيل الكاميرا عبر ملف HTML مباشر؛ افتح البرنامج عبر localhost أو HTTPS.');
    }
    if (typeof Html5Qrcode === 'undefined') {
        updateCameraButton('مكتبة مسح QR غير متاحة. تحقق من تحميل المكتبة ثم أعد المحاولة.');
        return;
    }

    attendanceCameraStarting = true;
    updateCameraButton('جارٍ طلب إذن الكاميرا...');
    try {
        if (!attendanceQrScanner) attendanceQrScanner = new Html5Qrcode('reader');
        await attendanceQrScanner.start(
            { facingMode: 'environment' },
            { fps: 10, qrbox: { width: 250, height: 250 } },
            (decodedText) => onCameraScan(decodedText),
            () => {}
        );
        attendanceCameraRunning = true;
        updateCameraButton();
    } catch (err) {
        const detail = (err && err.message) ? err.message : '';
        updateCameraButton('تعذّر تشغيل الكاميرا. اسمح للمتصفح باستخدام الكاميرا، وتأكد أنها غير مستخدمة في تطبيق آخر.' + (detail ? ' (' + detail + ')' : ''));
    } finally {
        attendanceCameraStarting = false;
        updateCameraButton(attendanceCameraRunning ? undefined : (document.getElementById('camera-status')?.textContent));
    }
}

// تاريخ اليوم حسب التوقيت المحلي للجهاز، لتجنب اختلاف التاريخ بسبب UTC.
function getLocalISODate(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function processScannedQR(qrValue) {
    const now = new Date();
    const today = getLocalISODate(now);
    const [holidays, weekendDays] = await Promise.all([
        getStoreData('holidays'),
        getWeekendDays()
    ]);

    // منع التسجيل في العطل الرسمية المضافة يدوياً.
    const holiday = holidays.find(h => h.date === today);
    if (holiday) {
        showScanError(`اليوم عطلة مدرسية${holiday.description ? ` (${holiday.description})` : ''}، لا يمكن تسجيل الحضور.`);
        return;
    }

    // منع التسجيل في أيام العطلة الأسبوعية المحددة من الإعدادات.
    if (weekendDays.includes(now.getDay())) {
        const weekdayName = WEEKDAYS_AR[now.getDay()];
        showScanError(`اليوم ${weekdayName} عطلة أسبوعية، لا يمكن تسجيل الحضور.`);
        return;
    }

    const students = await getStoreData('students');
    const student = students.find(s => s.seqId === qrValue);

    if (!student) {
        showScanError('رمز QR غير معروف أو غير مسجل في النظام!');
        return;
    }
    if (!studentInScope(student)) {
        showScanError(`الطالب (${student.name}) ليس ضمن الصفوف والشعب المخصصة لك. لم يُسجّل الحضور.`);
        return;
    }

    const leavesAll = await getStoreData('leaves');
    const activeLeave = findLeave(leavesAll, student.seqId, today);
    if (activeLeave && !isAdmin()) {
        showScanError(`الطالب (${student.name}) في إجازة (${activeLeave.type}) حتى ${activeLeave.to}. لا يمكن تسجيل حضوره؛ يرجى مراجعة الإدارة.`);
        return;
    }
    if (activeLeave) {
        const cutLeave = await appConfirm(`الطالب (${student.name}) في إجازة (${activeLeave.type}) من ${activeLeave.from} إلى ${activeLeave.to}.\nهل تريد قطع الإجازة من اليوم وتسجيل حضوره؟`);
        if (!cutLeave) {
            showScanError(`الطالب (${student.name}) ما زال في إجازة، ولم يُسجَّل الحضور.`);
            return;
        }

        // إنهاء الإجازة قبل اليوم مع الاحتفاظ بسجلها، أو حذفها إذا بدأت اليوم.
        const yesterday = getLocalISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
        if (activeLeave.from >= today) {
            await deleteStoreData('leaves', activeLeave.id);
        } else {
            activeLeave.to = yesterday;
            await saveStoreData('leaves', activeLeave);
        }
        await loadLeaves();
        await loadStudents();
    }

    const shift = document.getElementById('scan-shift').value;
    const type = isAdmin() ? document.getElementById('scan-type').value : 'lesson';
    const lesson = type === 'lesson' ? document.getElementById('scan-lesson').value : 'daily';
    const subject = type === 'lesson' ? (document.getElementById('scan-subject').value || '') : '';
    const selectedClass = type === 'lesson' ? (document.getElementById('scan-class').value || 'الكل') : 'الكل';
    const selectedSection = type === 'lesson' ? (document.getElementById('scan-section').value || 'الكل') : 'الكل';
    if (type === 'lesson' && selectedClass !== 'الكل' && (student.studentClass || '').trim() !== selectedClass) {
        showScanError(`الطالب (${student.name}) من صف ${student.studentClass || 'غير محدد'}، وليس من الصف المختار (${selectedClass}). لم يُسجّل الحضور.`);
        return;
    }
    if (type === 'lesson' && selectedSection !== 'الكل' && (student.section || '').trim() !== selectedSection) {
        showScanError(`الطالب (${student.name}) من الشعبة ${student.section || 'غير محددة'}، وليس من الشعبة المختارة (${selectedSection}). لم يُسجّل الحضور.`);
        return;
    }

    const attendanceRecords = await getStoreData('attendance');
    const isDuplicate = attendanceRecords.some(r => 
        r.studentId === student.seqId &&
        r.date === today &&
        r.status !== 'ملغى' &&
        r.type === type &&
        r.lesson === lesson &&
        (type !== 'lesson' || ((r.subject || '') === subject && (r.recordedBy || '') === (currentUser?.username || '')))
    );

    if (isDuplicate) {
        showScanError(`الطالب (${student.name}) مسجل حضور بالفعل اليوم لهذا الخيار!`);
        return;
    }

    const newRecord = {
        studentId: student.seqId,
        date: today,
        timestamp: new Date().toLocaleTimeString('ar-EG'),
        shift: shift,
        type: type,
        lesson: lesson,
        subject: subject,
        selectedClass: selectedClass,
        selectedSection: selectedSection,
        status: 'حاضر',
        recordedBy: currentUser?.username || '',
        recordedByName: currentUser?.name || ''
    };

    await saveStoreData('attendance', newRecord);
    playSuccessSound();

    document.getElementById('scan-placeholder').classList.add('hidden');
    document.getElementById('scan-error-details').classList.add('hidden');
    
    document.getElementById('scanned-student-name').innerText = student.name;
    document.getElementById('scanned-student-id').innerText = student.seqId;
    document.getElementById('scanned-student-class').innerText = student.studentClass;
    document.getElementById('scanned-student-section').innerText = student.section;
    document.getElementById('scanned-student-img').src = student.photo;
    document.getElementById('scanned-timestamp').innerText = `تاريخ: ${today} | وقت: ${newRecord.timestamp} | ${shift}` + (type === 'lesson' ? ` | ${lesson}${subject ? ' - ' + subject : ''}` : '');

    document.getElementById('scan-success-details').classList.remove('hidden');
}

function showScanError(msg) {
    playErrorSound();
    document.getElementById('scan-placeholder').classList.add('hidden');
    document.getElementById('scan-success-details').classList.add('hidden');
    document.getElementById('scan-error-msg').innerText = msg;
    document.getElementById('scan-error-details').classList.remove('hidden');
}
