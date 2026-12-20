async function printBarcodes(ids) {
    const students = scopeStudents(await getStoreData('students'));
    const list = (ids ? students.filter(x => ids.includes(x.seqId)) : students)
        .sort((a, b) => String(a.seqId).localeCompare(String(b.seqId), undefined, { numeric: true }));
    if (!list.length) { alert('لا يوجد طلاب لطباعة الباركود.'); return; }
    const wrap = byId('print-cards-wrapper');
    wrap.className = 'barcode-print-grid';
    wrap.innerHTML = '';
    list.forEach(st => {
        const box = document.createElement('div');
        box.className = 'barcode-print-card';
        box.style.cssText = 'background:#fff;color:#000;';
        const safeName = String(st.name || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
        const safeCode = String(st.seqId || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
        box.innerHTML = `<div class="barcode-print-name">${safeName}</div><svg class="print-barcode" data-code="${safeCode}"></svg>`;
        wrap.appendChild(box);
    });
    wrap.querySelectorAll('.print-barcode').forEach(svg => {
        try { JsBarcode(svg, svg.dataset.code, { format: 'CODE128', width: 1.6, height: 40, fontSize: 12, margin: 0, displayValue: true }); }
        catch (err) { svg.outerHTML = `<div style="font-family:monospace;font-weight:bold">${svg.dataset.code}</div>`; }
    });
    byId('print-output-container').classList.remove('hidden');
    setTimeout(() => {
        showPrintPreview();
        wrap.className = 'flex flex-wrap gap-4 justify-center p-4';
    }, 500);
}

// --- cm helpers & card background ---
const PX_PER_CM = 37.8; // 3.78 px per mm
function pxToCm(px) { return +((px || 0) / PX_PER_CM).toFixed(2); }

function updateSelectedElementCm(prop, value) {
    const cm = parseFloat(value);
    if (isNaN(cm) || cm < 0) { updateInspectorForm(); return; }
    updateSelectedElementProperty(prop, Math.round(cm * PX_PER_CM));
}

function getDefaultAcademicYear() {
    const n = new Date(); const y = n.getFullYear();
    return n.getMonth() >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

function applyCardBackground(div, tpl) {
    div.style.backgroundColor = tpl.bgColor || '#ffffff';
    if (tpl.bgImage) {
        div.style.backgroundImage = `url("${tpl.bgImage}")`;
        div.style.backgroundSize = tpl.bgFit || '100% 100%';
        div.style.backgroundPosition = 'center';
        div.style.backgroundRepeat = 'no-repeat';
    } else {
        div.style.backgroundImage = 'none';
    }
}

function handleBgImageUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(evt) {
        const img = new Image();
        img.onload = function() {
            // تصغير الصورة لتخفيف حجم التخزين (حتى 1800px كحد أقصى)
            const maxSide = 1000;
            const ratio = Math.min(1, maxSide / Math.max(img.width, img.height));
            const c = document.createElement('canvas');
            c.width = Math.round(img.width * ratio);
            c.height = Math.round(img.height * ratio);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            saveStateUndo();
            let q = 0.8, d = c.toDataURL('image/jpeg', q); while (d.length > 190000 && q > 0.3) { q -= 0.1; d = c.toDataURL('image/jpeg', q); }
            currentTemplate.bgImage = d;
            currentTemplate.bgFit = currentTemplate.bgFit || '100% 100%';
            renderDesignerCanvas();
            e.target.value = '';
        };
        img.src = evt.target.result;
    };
    reader.readAsDataURL(file);
}

function removeBgImage() {
    saveStateUndo();
    delete currentTemplate.bgImage;
    renderDesignerCanvas();
}

function updateBgFit() {
    saveStateUndo();
    currentTemplate.bgFit = document.getElementById('designer-bg-fit').value;
    renderDesignerCanvas();
}

function handleLogoUpload(e) {
    const file = e.target.files[0];
    if (file && selectedElementId) {
        const reader = new FileReader();
        reader.onload = async function(evt) {
            updateSelectedElementProperty('content', await shrinkDataURL(evt.target.result, 300, 0.85, true));
        };
        reader.readAsDataURL(file);
    }
}

function moveLayer(direction) {
    if (!selectedElementId) return;
    const index = currentTemplate.elements.findIndex(item => item.id === selectedElementId);
    if (index < 0) return;

    saveStateUndo();
    if (direction === 'up' && index < currentTemplate.elements.length - 1) {
        const temp = currentTemplate.elements[index];
        currentTemplate.elements[index] = currentTemplate.elements[index + 1];
        currentTemplate.elements[index + 1] = temp;
    } else if (direction === 'down' && index > 0) {
        const temp = currentTemplate.elements[index];
        currentTemplate.elements[index] = currentTemplate.elements[index - 1];
        currentTemplate.elements[index - 1] = temp;
    }
    renderDesignerCanvas();
}

function deleteSelectedElement() {
    if (!selectedElementId) return;
    saveStateUndo();
    currentTemplate.elements = currentTemplate.elements.filter(item => item.id !== selectedElementId);
    selectedElementId = null;
    renderDesignerCanvas();
}

function applyPresetSize() {
    const preset = document.getElementById('designer-preset-size').value;
    saveStateUndo();
    if (preset === 'cr80') {
        currentTemplate.widthMm = 85.6;
        currentTemplate.heightMm = 53.98;
    } else if (preset === 'vertical') {
        currentTemplate.widthMm = 53.98;
        currentTemplate.heightMm = 85.6;
    }
    renderDesignerCanvas();
}

function updateCanvasDimensions() {
    saveStateUndo();
    currentTemplate.widthMm = (parseFloat(document.getElementById('designer-card-w').value) * 10) || 85.6;
    currentTemplate.heightMm = (parseFloat(document.getElementById('designer-card-h').value) * 10) || 53.98;
    renderDesignerCanvas();
}

function updateCanvasBg() {
    saveStateUndo();
    currentTemplate.bgColor = document.getElementById('designer-card-bg').value;
    renderDesignerCanvas();
}

// --- PRINT ENGINE LOGIC (SINGLE & BATCH) ---
async function printSingleCardWithSelectedStudent() {
    const studentSeqId = document.getElementById('designer-preview-student').value;
    const students = await getStoreData('students');
    const student = students.find(s => s.seqId === studentSeqId) || await getPreviewStudentData('SAMPLE');

    renderPrintCards([student]);
}

function openBatchPrintModal() {
    document.getElementById('batch-print-modal').classList.remove('hidden');
}

function closeBatchPrintModal() {
    document.getElementById('batch-print-modal').classList.add('hidden');
}

async function executeBatchPrint() {
    closeBatchPrintModal();
    const filterClass = document.getElementById('batch-filter-class').value;
    const students = await getStoreData('students');
    
    const targetStudents = filterClass === 'ALL' ? students : students.filter(s => s.studentClass === filterClass);

    if (targetStudents.length === 0) {
        alert('لا يوجد طلاب مطبق عليهم خيار الفلترة المختار!');
        return;
    }

    renderPrintCards(targetStudents);
}

// طباعة الهويات: A4 عمودي، 5 هويات في كل صفحة (صف لكل طالب)
// العمود الأيمن = الوجه الأمامي، والعمود الأيسر = الوجه الخلفي (مطابق لنموذج PDF)
// تُطبع من نافذة مستقلة (iframe) حتى لا تتأثر بتنسيقات الصفحة الرئيسية.
// ===== خيارات طباعة الهويات =====
// الوضع: rotate = مُدارة 90° (لتملأ الإطار الأفقي)، normal = عادية أفقية بدون تدوير
// الجودة: تؤثر على دقة الصور فقط (القالب والتخطيط لا يتغيران) — الأقل جودة = أسرع تحضيراً
const ID_QUALITY = {
    draft:  { dpi: 110, q: 0.60, label: 'مسودة سريعة' },
    normal: { dpi: 200, q: 0.82, label: 'عادية' },
    high:   { dpi: 300, q: 0.92, label: 'عالية' }
};
