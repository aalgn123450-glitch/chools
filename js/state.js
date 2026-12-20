// IndexedDB Permanent Local Database Structure
let db;
const DB_NAME = 'SchoolQRDB_V2';
const DB_VERSION = 3;

// Default Template Preset Design Token
const DEFAULT_TEMPLATE_DATA = {
    id: 'default-cr80',
    name: 'الهوية الرسمية القياسية',
    widthMm: 85.6,
    heightMm: 53.98,
    bgColor: '#ffffff',
    elements: [
        { id: 'el_1', type: 'schoolName', content: '{اسم المدرسة}', x: 10, y: 12, w: 220, h: 24, fontSize: 13, fontFamily: 'Tajawal', fontWeight: 'bold', color: '#1e3a8a', textAlign: 'right' },
        { id: 'el_2', type: 'studyType', content: '{نوع الدراسة}', x: 10, y: 36, w: 220, h: 18, fontSize: 10, fontFamily: 'Tajawal', fontWeight: 'normal', color: '#2563eb', textAlign: 'right' },
        { id: 'el_3', type: 'studentPhoto', x: 232, y: 12, w: 80, h: 100, borderRadius: '8px', borderColor: '#cbd5e1' },
        { id: 'el_4', type: 'studentName', content: '{اسم الطالب}', x: 10, y: 62, w: 210, h: 22, fontSize: 12, fontFamily: 'Tajawal', fontWeight: 'bold', color: '#0f172a', textAlign: 'right' },
        { id: 'el_5', type: 'seqId', content: 'الرقم: {رقم التسلسل}', x: 10, y: 86, w: 120, h: 18, fontSize: 10, fontFamily: 'Tajawal', fontWeight: 'normal', color: '#334155', textAlign: 'right' },
        { id: 'el_6', type: 'classSection', content: 'الصف: {الصف} - {الشعبة}', x: 10, y: 106, w: 150, h: 18, fontSize: 10, fontFamily: 'Tajawal', fontWeight: 'normal', color: '#334155', textAlign: 'right' },
        { id: 'el_7', type: 'qrCode', x: 10, y: 128, w: 64, h: 64 },
        { id: 'el_8', type: 'barcode', x: 82, y: 138, w: 140, h: 48, color: '#000000' }
    ]
};

let currentTemplate = JSON.parse(JSON.stringify(DEFAULT_TEMPLATE_DATA));
let undoStack = [];
let redoStack = [];
let selectedElementId = null;
let currentDesignerSide = 'front';

function switchDesignerSide(side) {
    currentDesignerSide = side === 'back' ? 'back' : 'front';
    // Create a useful starter layout for the back the first time it is opened.
    if (currentDesignerSide === 'back' && !currentTemplate.elements.some(el => el.side === 'back')) {
        const backDefaults = [
            { type: 'motherName', x: 12, y: 16, w: 290, h: 22, label: 'اسم الأم' },
            { type: 'dobYear', x: 12, y: 44, w: 290, h: 22, label: 'سنة التولد' },
            { type: 'academicYear', x: 12, y: 72, w: 290, h: 22, label: 'العام الدراسي' },
            { type: 'parentPhone', x: 12, y: 100, w: 290, h: 22, label: 'هاتف ولي الأمر' },
            { type: 'issueDate', x: 12, y: 128, w: 140, h: 22, label: 'تاريخ الإصدار' },
            { type: 'expiryDate', x: 164, y: 128, w: 140, h: 22, label: 'تاريخ الانتهاء' }
        ];
        backDefaults.forEach((item, index) => currentTemplate.elements.push({
            id: 'el_back_' + Date.now() + '_' + index, side: 'back', type: item.type,
            x: item.x, y: item.y, w: item.w, h: item.h, fontSize: 10,
            fontFamily: 'Tajawal', fontWeight: index === 0 ? 'bold' : 'normal',
            color: '#1f2937', textAlign: 'right', showLabel: true, label: item.label
        }));
    }
    const front = document.getElementById('designer-front-btn');
    const back = document.getElementById('designer-back-btn');
    front.className = currentDesignerSide === 'front' ? 'bg-indigo-600 text-white px-3 py-1.5 rounded text-xs font-bold' : 'px-3 py-1.5 rounded text-xs font-bold text-gray-700';
    back.className = currentDesignerSide === 'back' ? 'bg-indigo-600 text-white px-3 py-1.5 rounded text-xs font-bold' : 'px-3 py-1.5 rounded text-xs font-bold text-gray-700';
    selectedElementId = null;
    renderDesignerCanvas();
}
