// ===== معاينة الطباعة (window.print لا يعمل في الصفحات المنشورة) =====
function showPrintPreview(cb){
    const c=document.getElementById('print-output-container');c.classList.remove('hidden');c.classList.add('preview');
    const bar=document.createElement('div');bar.id='print-bar';bar.className='no-print';
    bar.style.cssText='position:fixed;top:0;left:0;right:0;z-index:10000;background:#312e81;color:#fff;padding:10px 14px;display:flex;gap:12px;align-items:center;justify-content:space-between;direction:rtl;font:700 13px Tajawal,sans-serif';
    const t=document.createElement('span');t.textContent='معاينة الطباعة — للطباعة أو حفظ PDF: من قائمة الصفحة اختر Export ← PDF';bar.appendChild(t);
    const x=document.createElement('button');x.textContent='إغلاق';x.style.cssText='background:#fff;color:#312e81;border-radius:8px;padding:6px 14px';
    x.onclick=()=>{bar.remove();c.classList.remove('preview');c.classList.add('hidden');if(cb)cb();};bar.appendChild(x);document.body.appendChild(bar);
}

// App Initialization
document.addEventListener('DOMContentLoaded', async () => {
    await initDB();
    await initAuth();
    await ensureDefaultTemplate();
    updateSoundButton();
    document.addEventListener('pointerdown', getAudioCtx, { once: true });
    document.addEventListener('keydown', getAudioCtx, { once: true });
    loadSettings();
    populateSubjectSelects();
    loadStudents();
    loadHolidays();
    loadTemplatesList();
    updateCameraButton();

    const reportToday = getLocalISODate();
    document.getElementById('report-period').value = 'day';
    document.getElementById('report-from').value = reportToday;
    document.getElementById('report-to').value = reportToday;
    toggleReportPeriod();
    renderAttendanceReport();

    // Barcode hardware reader automatic keypress listener
    const qrInput = document.getElementById('qr-input-field');
    qrInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            processScannedQR(qrInput.value.trim());
            qrInput.value = '';
        }
    });
});

async function ensureDefaultTemplate() {
    const templates = await getStoreData('templates');
    if (templates.length === 0) {
        await saveStoreData('templates', DEFAULT_TEMPLATE_DATA);
        await saveStoreData('settings', { key: 'defaultTemplateId', value: DEFAULT_TEMPLATE_DATA.id });
    }
}

// Navigation
function switchTab(tabId) {
    if (typeof canAccessTab === 'function' && !canAccessTab(tabId)) return;
    document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
    document.querySelectorAll('.nav-btn').forEach(el => {
        el.classList.remove('bg-indigo-50', 'text-indigo-700', 'font-bold');
        el.classList.add('hover:bg-gray-100', 'text-gray-700', 'font-medium');
    });

    document.getElementById(tabId).classList.remove('hidden');
    const btn = document.getElementById('btn-' + tabId.replace('tab-', ''));
    if (btn) btn.classList.add('bg-indigo-50', 'text-indigo-700', 'font-bold');

    if (tabId === 'tab-designer') renderDesignerCanvas();
    if (tabId === 'tab-reports') renderAttendanceReport();
    if (tabId === 'tab-leaves') loadLeaves();
    if (tabId === 'tab-users') loadUsersTab();
    if (tabId === 'tab-trep') initTeacherReportTab();
    if (tabId === 'tab-attendance') document.getElementById('qr-input-field').focus();
}

// --- VISUAL ID CARD DESIGNER LOGIC ---
async function loadTemplatesList() {
    const templates = await getStoreData('templates');
    const settings = await getStoreData('settings');
    const defaultId = settings.find(s => s.key === 'defaultTemplateId')?.value || DEFAULT_TEMPLATE_DATA.id;

    const select = document.getElementById('designer-template-select');
    select.innerHTML = '';

    templates.forEach(t => {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.innerText = t.name + (t.id === defaultId ? ' (الافتراضي)' : '');
        select.appendChild(opt);
    });

    const loadedT = templates.find(t => t.id === defaultId) || templates[0] || DEFAULT_TEMPLATE_DATA;
    currentTemplate = JSON.parse(JSON.stringify(loadedT));
    select.value = currentTemplate.id;

    // Load Preview Student options
    const students = await getStoreData('students');
    const studentSelect = document.getElementById('designer-preview-student');
    studentSelect.innerHTML = '<option value="SAMPLE">طالب افتراضي لتجربة المعاينة</option>';
    students.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.seqId;
        opt.innerText = `${s.name} (${s.seqId})`;
        studentSelect.appendChild(opt);
    });

    renderDesignerCanvas();
}

async function loadSelectedTemplate() {
    const id = document.getElementById('designer-template-select').value;
    const templates = await getStoreData('templates');
    const t = templates.find(item => item.id === id);
    if (t) {
        saveStateUndo();
        currentTemplate = JSON.parse(JSON.stringify(t));
        renderDesignerCanvas();
    }
}

function saveStateUndo() {
    undoStack.push(JSON.stringify(currentTemplate));
    redoStack = [];
}

function designerUndo() {
    if (undoStack.length > 0) {
        redoStack.push(JSON.stringify(currentTemplate));
        currentTemplate = JSON.parse(undoStack.pop());
        renderDesignerCanvas();
    }
}

function designerRedo() {
    if (redoStack.length > 0) {
        undoStack.push(JSON.stringify(currentTemplate));
        currentTemplate = JSON.parse(redoStack.pop());
        renderDesignerCanvas();
    }
}

async function createNewTemplatePrompt() {
    const name = await appPrompt('أدخل اسم القالب الجديد:');
    if (name) {
        saveStateUndo();
        const newId = 'template_' + Date.now();
        currentTemplate = {
            id: newId,
            name: name,
            widthMm: 85.6,
            heightMm: 53.98,
            bgColor: '#ffffff',
            elements: []
        };
        await saveCurrentTemplate();
        await loadTemplatesList();
        document.getElementById('designer-template-select').value = newId;
    }
}

async function saveCurrentTemplate() {
    await saveStoreData('templates', currentTemplate);
    alert('تم حفظ القالب بنجاح في التخزين الدائم!');
}

async function setDefaultTemplate() {
    await saveStoreData('settings', { key: 'defaultTemplateId', value: currentTemplate.id });
    alert(`تم تعيين القالب (${currentTemplate.name}) كقالب افتراضي لطباعة هويات الطلاب.`);
    loadTemplatesList();
}

function renderDesignerCanvas() {
    const mmToPx = 3.78; // Scale factor for mm to px display
    const canvas = document.getElementById('designer-canvas');
    canvas.style.width = (currentTemplate.widthMm * mmToPx) + 'px';
    canvas.style.height = (currentTemplate.heightMm * mmToPx) + 'px';
    applyCardBackground(canvas, currentTemplate);
    canvas.innerHTML = '';

    // Update size inputs
    document.getElementById('designer-card-w').value = +(currentTemplate.widthMm / 10).toFixed(2);
    document.getElementById('designer-card-h').value = +(currentTemplate.heightMm / 10).toFixed(2);
    document.getElementById('designer-bg-fit').value = currentTemplate.bgFit || '100% 100%';
    document.getElementById('designer-card-bg').value = currentTemplate.bgColor || '#ffffff';

    // Get Student for binding values
    const studentSeqId = document.getElementById('designer-preview-student').value;
    getPreviewStudentData(studentSeqId).then(student => {
        getStoreData('settings').then(settings => {
            const schoolName = settings.find(s => s.key === 'schoolName')?.value || 'اسم المدرسة النموذجية';
            const studyType = settings.find(s => s.key === 'studyType')?.value || 'حكومي - بنين';
            const academicYear = settings.find(s => s.key === 'academicYear')?.value || getDefaultAcademicYear();

            currentTemplate.elements.filter(el => (el.side || 'front') === currentDesignerSide).forEach(el => {
                const elDiv = document.createElement('div');
                elDiv.className = `canvas-element ${el.id === selectedElementId ? 'selected' : ''}`;
                elDiv.style.left = el.x + 'px';
                elDiv.style.top = el.y + 'px';
                elDiv.style.width = el.w + 'px';
                elDiv.style.height = el.h + 'px';

                // Apply Content based on Element Type & Dynamic Binding
                renderElementContent(elDiv, el, student, schoolName, studyType, academicYear);

                // Attach Event Listeners for Selection & Dragging
                elDiv.onpointerdown = (e) => selectAndDragElement(e, el.id);

                canvas.appendChild(elDiv);
            });

            updateInspectorForm();
        });
    });
}

async function getPreviewStudentData(seqId) {
    if (seqId !== 'SAMPLE') {
        const students = await getStoreData('students');
        const found = students.find(s => s.seqId === seqId);
        if (found) return found;
    }
    return {
        seqId: '1001',
        name: 'محمد أحمد علي',
        motherName: 'فاطمة حسن',
        studentClass: 'الأول المتوسط',
        section: 'أ',
        dobYear: '2010',
        parentPhone: '07700000000',
        studentPhone: '07800000000',
        photo: 'https://via.placeholder.com/150'
    };
}

function renderElementContent(container, el, student, schoolName, studyType, academicYear) {
    container.style.fontSize = (el.fontSize || 12) + 'px';
    container.style.fontFamily = el.fontFamily || 'Tajawal';
    container.style.fontWeight = el.fontWeight || 'normal';
    container.style.color = el.color || '#000000';
    container.style.justifyContent = el.textAlign === 'center' ? 'center' : (el.textAlign === 'left' ? 'flex-end' : 'flex-start');
    const lab = (v) => {
        if (el.showLabel === false) return v;
        const l = (el.label !== undefined) ? el.label : (DEFAULT_LABELS[el.type] || '');
        return l ? `${l}: ${v}` : v;
    };

    if (el.type === 'schoolName') container.innerText = schoolName;
    else if (el.type === 'studyType') container.innerText = studyType;
    else if (el.type === 'academicYear') container.innerText = lab(student.academicYear || academicYear || '');
    else if (el.type === 'motherName') container.innerText = lab(student.motherName || '');
    else if (el.type === 'issueDate' || el.type === 'expiryDate') container.innerText = lab(resolveCardDate(el));
    else if (el.type === 'studentName') container.innerText = lab(student.name);
    else if (el.type === 'seqId') container.innerText = lab(student.seqId);
    else if (el.type === 'classSection') container.innerText = lab(`${student.studentClass} - ${student.section}`);
    else if (el.type === 'dobYear') container.innerText = lab(student.dobYear);
    else if (el.type === 'parentPhone') container.innerText = lab(student.parentPhone);
    else if (el.type === 'studentPhone') container.innerText = lab(student.studentPhone || student.phone || '');
    else if (el.type === 'customText') container.innerText = el.content || 'نص حر';
    else if (el.type === 'studentPhoto') {
        const img = document.createElement('img');
        img.src = student.photo;
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'cover';
        img.style.borderRadius = el.borderRadius || '0px';
        img.style.border = `1px solid ${el.borderColor || '#ccc'}`;
        container.appendChild(img);
    } else if (el.type === 'logo') {
        const img = document.createElement('img');
        img.src = el.content || 'https://via.placeholder.com/80?text=Logo';
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'contain';
        container.appendChild(img);
    } else if (el.type === 'qrCode') {
        container.innerHTML = '';
        new QRCode(container, { text: student.seqId, width: el.w, height: el.h });
    } else if (el.type === 'barcode') {
        container.innerHTML = `<div style="font-family:'monospace'; letter-spacing:2px; font-weight:bold; border:1px solid #000; padding:2px; width:100%; text-center">|||| | ||||| ||| ${student.seqId}</div>`;
    } else if (el.type === 'shape') {
        container.style.backgroundColor = el.backgroundColor || '#e2e8f0';
    }
}

// Element Drag & Selection Handling
function selectAndDragElement(e, id) {
    // Pointer Events تدعم الماوس واللمس على الهاتف والكمبيوتر.
    e.preventDefault();
    e.stopPropagation();
    selectedElementId = id;
    saveStateUndo();

    const el = currentTemplate.elements.find(item => item.id === id);
    if (!el) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const initialX = el.x;
    const initialY = el.y;
    const pointerId = e.pointerId;

    document.onpointermove = (moveEvent) => {
        if (moveEvent.pointerId !== pointerId) return;
        moveEvent.preventDefault();
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        el.x = Math.max(0, initialX + dx);
        el.y = Math.max(0, initialY + dy);
        renderDesignerCanvas();
    };

    const stopDragging = (endEvent) => {
        if (endEvent && endEvent.pointerId !== pointerId) return;
        document.onpointermove = null;
        document.onpointerup = null;
        document.onpointercancel = null;
    };

    document.onpointerup = stopDragging;
    document.onpointercancel = stopDragging;

    renderDesignerCanvas();
}

function addElement(type) {
    saveStateUndo();
    const newEl = {
        id: 'el_' + Date.now(),
        type: type,
        side: currentDesignerSide,
        x: 20,
        y: 20,
        w: (type === 'studentPhoto' || type === 'qrCode') ? 60 : 150,
        h: (type === 'studentPhoto' || type === 'qrCode') ? 60 : 20,
        fontSize: 12,
        fontFamily: 'Tajawal',
        fontWeight: 'normal',
        color: '#000000',
        textAlign: 'right'
    };
    if (type === 'customText') newEl.content = 'نص جديد مخصص';
    currentTemplate.elements.push(newEl);
    selectedElementId = newEl.id;
    renderDesignerCanvas();
}

function updateInspectorForm() {
    const form = document.getElementById('element-inspector-form');
    const empty = document.getElementById('element-inspector-empty');

    if (!selectedElementId) {
        form.classList.add('hidden');
        empty.classList.remove('hidden');
        return;
    }

    const el = currentTemplate.elements.find(item => item.id === selectedElementId);
    if (!el) return;

    form.classList.remove('hidden');
    empty.classList.add('hidden');

    document.getElementById('inspector-type').innerText = el.type;
    document.getElementById('inspector-pos-x').value = pxToCm(el.x);
    document.getElementById('inspector-pos-y').value = pxToCm(el.y);
    document.getElementById('inspector-size-w').value = pxToCm(el.w);
    document.getElementById('inspector-size-h').value = pxToCm(el.h);

    // Visibility of Sub-controls
    document.getElementById('inspector-text-content-box').classList.toggle('hidden', el.type !== 'customText');
    document.getElementById('inspector-logo-box').classList.toggle('hidden', el.type !== 'logo');
    document.getElementById('inspector-photo-controls').classList.toggle('hidden', el.type !== 'studentPhoto');
    document.getElementById('inspector-shape-controls').classList.toggle('hidden', el.type !== 'shape');
    const labeled = LABELED_TYPES.includes(el.type);
    document.getElementById('inspector-label-box').classList.toggle('hidden', !labeled);
    if (labeled) {
        document.getElementById('inspector-show-label').checked = el.showLabel !== false;
        document.getElementById('inspector-label-text').value = (el.label !== undefined) ? el.label : DEFAULT_LABELS[el.type];
    }
    const isDateEl = el.type === 'issueDate' || el.type === 'expiryDate';
    document.getElementById('inspector-date-box').classList.toggle('hidden', !isDateEl);
    if (isDateEl) document.getElementById('inspector-date-val').value = el.dateValue || '';

    if (el.type === 'customText') document.getElementById('inspector-text-val').value = el.content || '';
    if (el.fontSize) document.getElementById('inspector-font-size').value = el.fontSize;
    if (el.fontFamily) document.getElementById('inspector-font-family').value = el.fontFamily;
    if (el.color) document.getElementById('inspector-color').value = el.color;
    if (el.fontWeight) document.getElementById('inspector-font-weight').value = el.fontWeight;
    if (el.textAlign) document.getElementById('inspector-text-align').value = el.textAlign;
}

function updateSelectedElementProperty(prop, value) {
    if (!selectedElementId) return;
    const el = currentTemplate.elements.find(item => item.id === selectedElementId);
    if (el) {
        el[prop] = value;
        renderDesignerCanvas();
    }
}

// --- sounds ---
let soundEnabled = true;
try { soundEnabled = localStorage.getItem('soundEnabled') !== '0'; } catch (e) {}
let audioCtx = null;
