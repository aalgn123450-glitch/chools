function getIdPrintMode() {
    let v = 'rotate';
    try { v = localStorage.getItem('idPrintMode') || 'rotate'; } catch (e) {}
    return v === 'normal' ? 'normal' : 'rotate';
}
function getIdPrintQuality() {
    let v = 'normal';
    try { v = localStorage.getItem('idPrintQuality') || 'normal'; } catch (e) {}
    return ID_QUALITY[v] ? v : 'normal';
}
function setIdPrintMode(v) {
    try { localStorage.setItem('idPrintMode', v); } catch (e) {}
    document.querySelectorAll('.id-print-mode-select').forEach(sel => sel.value = v);
}
function setIdPrintQuality(v) {
    try { localStorage.setItem('idPrintQuality', v); } catch (e) {}
    document.querySelectorAll('.id-print-quality-select').forEach(sel => sel.value = v);
}
document.addEventListener('DOMContentLoaded', () => { setIdPrintMode(getIdPrintMode()); setIdPrintQuality(getIdPrintQuality()); });

// القالب (شبكة الصفحة) ثابت دائماً: A4 عمودي، 5 صفوف × عمودان، إطار 88×58 ملم
const ID_PRINT = { cellW: 88, cellH: 58, gapY: 1, colGap: 14, left: 9.8, top: 1.4, perPage: 5 };

// تصغير الصور إلى الدقة المطلوبة فقط (أهم سبب لبطء الطباعة الجماعية هو الصور الكبيرة)
const _scaledImgCache = new Map();
async function decodeForScaling(src) {
    // createImageBitmap أخف على الذاكرة ويمكن تحريره فوراً (close) — أنسب لعشرات الصور الكبيرة
    try {
        const blob = await (await fetch(src)).blob();
        const bmp = await createImageBitmap(blob);
        return { w: bmp.width, h: bmp.height, draw: (ctx, cw, ch) => ctx.drawImage(bmp, 0, 0, cw, ch), close: () => bmp.close && bmp.close() };
    } catch (e) {}
    const img = new Image();
    img.src = src;
    await img.decode();
    return { w: img.naturalWidth, h: img.naturalHeight, draw: (ctx, cw, ch) => ctx.drawImage(img, 0, 0, cw, ch), close: () => { img.src = ''; } };
}
async function getScaledImage(cacheKey, src, targetW, targetH, quality) {
    if (!src || typeof src !== 'string' || !src.startsWith('data:image')) return src;
    const key = cacheKey + '|' + Math.round(targetW) + 'x' + Math.round(targetH) + '|' + quality;
    if (_scaledImgCache.has(key)) return _scaledImgCache.get(key);
    let out = src;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const d = await decodeForScaling(src);
            const ratio = Math.max(targetW / d.w, targetH / d.h);
            if (ratio < 0.9) {
                const c = document.createElement('canvas');
                c.width = Math.max(1, Math.round(d.w * ratio));
                c.height = Math.max(1, Math.round(d.h * ratio));
                const ctx = c.getContext('2d');
                ctx.imageSmoothingQuality = 'high';
                d.draw(ctx, c.width, c.height);
                const isPng = /^data:image\/(png|svg|gif)/.test(src);
                out = isPng ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', quality);
                c.width = c.height = 0;
                if (out.length >= src.length) out = src;
            }
            d.close();
            break;
        } catch (e) {
            out = src;
            await new Promise(r => setTimeout(r, 60 * (attempt + 1)));
        }
    }
    _scaledImgCache.set(key, out);
    return out;
}

function showPrintProgress(text, pct) {
    let box = document.getElementById('print-progress');
    if (!box) {
        box = document.createElement('div');
        box.id = 'print-progress';
        box.style.cssText = 'position:fixed;inset:0;z-index:300;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font-family:Tajawal,sans-serif;direction:rtl;';
        box.innerHTML = '<div style="background:#fff;border-radius:14px;padding:22px 28px;min-width:260px;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.3)"><div id="print-progress-text" style="font-weight:700;margin-bottom:12px"></div><div style="height:10px;background:#e5e7eb;border-radius:9px;overflow:hidden"><div id="print-progress-bar" style="height:100%;width:0;background:#4f46e5;transition:width .15s"></div></div></div>';
        document.body.appendChild(box);
    }
    document.getElementById('print-progress-text').textContent = text;
    document.getElementById('print-progress-bar').style.width = Math.max(0, Math.min(100, pct)) + '%';
}
function hidePrintProgress() { document.getElementById('print-progress')?.remove(); }
const nextFrame = () => new Promise(r => setTimeout(r, 0));

async function renderPrintCards(studentsList) {
    showPrintProgress('جارٍ تجهيز الهويات...', 0);
    await nextFrame();
    try {
        const settings = await getStoreData('settings');
        const schoolName = settings.find(s => s.key === 'schoolName')?.value || 'المدرسة النموذجية';
        const studyType = settings.find(s => s.key === 'studyType')?.value || 'عام';
        const academicYear = settings.find(s => s.key === 'academicYear')?.value || getDefaultAcademicYear();

        const mmToPx = 3.78;
        const G = ID_PRINT;
        const tpl = currentTemplate;
        const tw = tpl.widthMm, th = tpl.heightMm;
        const mode = getIdPrintMode();
        const Q = ID_QUALITY[getIdPrintQuality()];
        const k = Q.dpi / 96;   // نسبة الدقة المطلوبة إلى 96dpi

        // الوضع: مُدارة 90° للهوية العمودية فقط، أو عادية بدون تدوير. لا يُكبَّر القالب أبداً.
        const rotate = mode === 'rotate' && th > tw;
        const bw = rotate ? th : tw, bh = rotate ? tw : th;
        const scale = Math.min(1, G.cellW / bw, G.cellH / bh);
        const offX = (G.cellW - bw * scale) / 2, offY = (G.cellH - bh * scale) / 2;

        // 1) تجهيز الصور مرة واحدة: الخلفية + الشعارات + صور الطلاب بدقة الطباعة المطلوبة
        const bgScaled = tpl.bgImage ? await getScaledImage('bg', tpl.bgImage, tw * scale * mmToPx * k, th * scale * mmToPx * k, Q.q) : null;
        const logoMap = {};
        for (const el of tpl.elements) if (el.type === 'logo' && el.content) logoMap[el.id] = await getScaledImage('logo' + el.id, el.content, el.w * scale * k, el.h * scale * k, Q.q);
        const photoEls = tpl.elements.filter(e => e.type === 'studentPhoto');
        const pw = Math.max(0, ...photoEls.map(e => e.w)) * scale * k, ph = Math.max(0, ...photoEls.map(e => e.h)) * scale * k;
        const prepared = [];
        const CH = 3;
        for (let i = 0; i < studentsList.length; i += CH) {
            const part = await Promise.all(studentsList.slice(i, i + CH).map(async st =>
                Object.assign({}, st, { photo: photoEls.length ? await getScaledImage('p' + st.seqId, st.photo, pw, ph, Q.q) : st.photo })));
            prepared.push(...part);
            showPrintProgress(`تجهيز الصور ${Math.min(prepared.length, studentsList.length)} / ${studentsList.length}`, (prepared.length / studentsList.length) * 50);
            await nextFrame();
        }

        // 2) بناء الهويات
        const buildCard = (student, side) => {
            const cardDiv = document.createElement('div');
            cardDiv.className = 'id-card-rendered';
            cardDiv.style.width = (tw * mmToPx * scale) + 'px';
            cardDiv.style.height = (th * mmToPx * scale) + 'px';
            tpl.elements.filter(el0 => (el0.side || 'front') === side).forEach(el0 => {
                const el = Object.assign({}, el0, { x: el0.x * scale, y: el0.y * scale, w: el0.w * scale, h: el0.h * scale, fontSize: (el0.fontSize || 12) * scale });
                if (logoMap[el0.id]) el.content = logoMap[el0.id];
                if (/px$/.test(el.borderRadius || '') && el.borderRadius !== '9999px') el.borderRadius = (parseFloat(el.borderRadius) * scale) + 'px';
                const elDiv = document.createElement('div');
                elDiv.className = 'canvas-element';
                elDiv.style.left = el.x + 'px';
                elDiv.style.top = el.y + 'px';
                elDiv.style.width = el.w + 'px';
                elDiv.style.height = el.h + 'px';
                renderElementContent(elDiv, el, student, schoolName, studyType, academicYear);
                cardDiv.appendChild(elDiv);
            });
            // رموز QR (canvas) -> صور حتى تنتقل سليمة إلى نافذة الطباعة
            cardDiv.querySelectorAll('canvas').forEach(cv => {
                const img = new Image();
                img.src = cv.toDataURL('image/png');
                img.style.cssText = `display:block;width:${cv.style.width || cv.width + 'px'};height:${cv.style.height || cv.height + 'px'};`;
                cv.parentNode.querySelectorAll('img:not([src]), img[src=""]').forEach(x => x.remove());
                cv.replaceWith(img);
            });
            return cardDiv;
        };

        const pages = document.createElement('div');
        for (let i = 0; i < prepared.length; i += G.perPage) {
            const page = document.createElement('div');
            page.className = 'id-print-page';
            const frames = [];
            prepared.slice(i, i + G.perPage).forEach((student, row) => {
                const y = G.top + row * (G.cellH + G.gapY);
                // يسار الورقة: الخلف | يمين الورقة: الوجه
                [['back', G.left], ['front', G.left + G.cellW + G.colGap]].forEach(([side, x]) => {
                    const card = buildCard(student, side);
                    if (rotate) {
                        // موضع التخطيط عند (0,0) ثم يُنقل ويُدار بصرياً (يتجنب القص عند حافة الصفحة)
                        card.style.left = '0'; card.style.top = '0';
                        card.style.transformOrigin = '0 0';
                        card.style.transform = `translate(${x + offX + bw * scale}mm, ${y + offY}mm) rotate(90deg)`;
                        page.appendChild(card);
                        const frame = document.createElement('div');
                        frame.className = 'id-print-frame';
                        frame.style.left = x + 'mm'; frame.style.top = y + 'mm';
                        frames.push(frame);
                    } else {
                        const cell = document.createElement('div');
                        cell.className = 'id-print-cell';
                        cell.style.left = x + 'mm';
                        cell.style.top = y + 'mm';
                        card.style.left = offX + 'mm';
                        card.style.top = offY + 'mm';
                        cell.appendChild(card);
                        page.appendChild(cell);
                    }
                });
            });
            frames.forEach(f => page.appendChild(f));
            pages.appendChild(page);
            showPrintProgress(`بناء الصفحات ${Math.min(i + G.perPage, prepared.length)} / ${prepared.length}`, 50 + (Math.min(i + G.perPage, prepared.length) / prepared.length) * 45);
            await nextFrame();
        }

        // الخلفية تُكتب مرة واحدة في CSS بدل تكرارها داخل كل هوية
        const bgCss = `background-color: ${tpl.bgColor || '#ffffff'};` + (bgScaled
            ? ` background-image: url("${bgScaled}"); background-size: ${tpl.bgFit || '100% 100%'}; background-position: center; background-repeat: no-repeat;` : '');
        const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>طباعة الهويات</title>
            <link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cairo:wght@400;600;700;800&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
            <style>
                @page { size: A4 portrait; margin: 0; }
                html, body { margin: 0; padding: 0; background: #fff; }
                * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .id-print-page { direction: ltr; position: relative; width: 210mm; height: 296.5mm; overflow: hidden; page-break-after: always; break-after: page; }
                .id-print-page:last-child { page-break-after: auto; break-after: auto; }
                .id-print-cell { position: absolute; width: ${G.cellW}mm; height: ${G.cellH}mm; border: 0.3mm solid #000; overflow: hidden; background: #fff; }
                .id-print-frame { position: absolute; width: ${G.cellW}mm; height: ${G.cellH}mm; border: 0.3mm solid #000; background: transparent; z-index: 5; }
                .id-card-rendered { position: absolute; overflow: hidden; ${bgCss} }
                .canvas-element { position: absolute; display: flex; align-items: center; justify-content: center; }
            </style></head><body>${pages.innerHTML}</body></html>`;

        showPrintProgress('جارٍ فتح نافذة الطباعة...', 97);
        await nextFrame();
        const iframe = document.createElement('iframe');
        iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;';
        document.body.appendChild(iframe);
        const doc = iframe.contentDocument;
        doc.open(); doc.write(html); doc.close();
        await new Promise(r => { iframe.onload = r; setTimeout(r, 1500); });
        try { await iframe.contentDocument.fonts.ready; } catch (e) {}
        hidePrintProgress();
        const win = iframe.contentWindow;
        win.onafterprint = () => iframe.remove();
        setTimeout(() => iframe.remove(), 5 * 60 * 1000);
        win.focus();
        win.print();
    } catch (err) {
        hidePrintProgress();
        console.error(err);
        alert('تعذّر تجهيز الطباعة: ' + (err && err.message ? err.message : err));
    }
}
