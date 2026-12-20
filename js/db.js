// ===== طبقة البيانات المشتركة (db) — كل جهاز يرى التعديلات فوراً =====
const STORES=['settings','students','attendance','holidays','templates','leaves','users'];
const KEYS={settings:'key',students:'seqId',attendance:'id',holidays:'date',templates:'id',leaves:'id',users:'username'};
const CACHE={}; let sdb=null, refreshT=null, usersSrv=false;
const persistLocal=n=>{if(!sdb){try{localStorage.setItem('sqr_local_'+n,JSON.stringify([...CACHE[n].values()]));}catch(e){alert('الذاكرة المحلية ممتلئة — احذف صوراً أو بيانات قديمة.');}}};
// alert() لا يظهر في الصفحات المنشورة → رسائل منبثقة بديلة
window.alert=function(m){try{let box=document.getElementById('toast-box');if(!box){box=document.createElement('div');box.id='toast-box';box.className='no-print';box.style.cssText='position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:99999;display:flex;flex-direction:column;gap:8px;width:min(92vw,420px);direction:rtl';document.body.appendChild(box);}
    const t=document.createElement('div');t.textContent=String(m);t.style.cssText='background:#1e293b;color:#fff;padding:12px 16px;border-radius:12px;font:600 14px/1.6 Tajawal,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3);cursor:pointer';
    t.onclick=()=>t.remove();box.appendChild(t);setTimeout(()=>t.remove(),6000);}catch(e){}};
// معرّف وثيقة آمن (يحوّل الأحرف غير المسموحة مثل العربية)
const dk=k=>String(k).replace(/[^A-Za-z0-9_\-.~:@+]/g,c=>'_u'+c.codePointAt(0).toString(16)+'_');
// تصغير الصور قبل الحفظ في القاعدة المشتركة (حد الوثيقة صغير)
function shrinkDataURL(src,maxSide,q,png){return new Promise(res=>{const im=new Image();im.onload=()=>{const r=Math.min(1,maxSide/Math.max(im.width,im.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*r));c.height=Math.max(1,Math.round(im.height*r));c.getContext('2d').drawImage(im,0,0,c.width,c.height);let d=png?c.toDataURL('image/png'):c.toDataURL('image/jpeg',q);if(png&&d.length>150000)d=c.toDataURL('image/jpeg',q);res(d);};im.onerror=()=>res(src);im.src=src;});}
STORES.forEach(n=>CACHE[n]=new Map());
function syncBadge(t,ok){let e=document.getElementById('sync-badge');if(!e){e=document.createElement('div');e.id='sync-badge';e.className='no-print';e.style.cssText='position:fixed;bottom:calc(8px + env(safe-area-inset-bottom,0px));left:8px;z-index:9000;font:700 11px Tajawal,sans-serif;padding:4px 10px;border-radius:999px;background:#fff;box-shadow:0 1px 4px #0003';document.body.appendChild(e);}e.textContent=t;e.style.color=ok?'#166534':'#b91c1c';}
function scheduleRefresh(){clearTimeout(refreshT);refreshT=setTimeout(()=>{
    const ae=document.activeElement;if(ae&&/INPUT|TEXTAREA|SELECT/.test(ae.tagName)&&ae.id!=='qr-input-field')return;
    if(document.getElementById('print-bar'))return;
    const v=[...document.querySelectorAll('.tab-content')].find(e=>!e.classList.contains('hidden'));if(!v)return;
    try{ if(v.id==='tab-students'&&typeof loadStudents==='function')loadStudents(); else if(['tab-reports','tab-leaves','tab-users'].includes(v.id))switchTab(v.id);}catch(e){}
},700);}
function initDB(){return new Promise(async(resolve)=>{
    try{ if(typeof claude!=='undefined') sdb=await claude.use('db'); }catch(e){}
    if(!sdb && FIREBASE_CONFIG.projectId){
        try{
            for(const u of ['https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js','https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js'])
                await new Promise((ok,no)=>{const s=document.createElement('script');s.src=u;s.onload=ok;s.onerror=no;document.head.appendChild(s);});
            firebase.initializeApp(FIREBASE_CONFIG); sdb=firebase.firestore();
        }catch(e){ sdb=null; }
    }
    if(!sdb){ // وضع محلي بدون مزامنة (يُحفظ في متصفح هذا الجهاز فقط)
        STORES.forEach(n=>{try{const a=JSON.parse(localStorage.getItem('sqr_local_'+n)||'[]');CACHE[n]=new Map(a.map(x=>[dk(x[KEYS[n]]),x]));}catch(e){}});
        syncBadge('💾 محلي فقط — لم تُضبط المزامنة',false);resolve();return;
    }
    let pending=STORES.length;const done=()=>{if(--pending===0){clearTimeout(t);syncBadge('🟢 متزامن',true);resolve();}};
    const t=setTimeout(()=>{syncBadge('⚠ تأخر الاتصال',false);resolve();},10000);
    STORES.forEach(n=>{let first=true;
        sdb.collection(n).onSnapshot(snap=>{
            const m=new Map();snap.docs.forEach(d=>m.set(d.id,structuredClone(d.data())));CACHE[n]=m;if(n==='users')usersSrv=!(snap.metadata&&snap.metadata.fromCache);
            if(first){first=false;done();}else scheduleRefresh();
        },()=>{if(first){first=false;done();}});
    });
});}
function getStoreData(n){return Promise.resolve([...CACHE[n].values()]);}
async function saveStoreData(n,item){
    if(item[KEYS[n]]==null)item[KEYS[n]]=Date.now()*1000+Math.floor(Math.random()*1000);
    const k=dk(item[KEYS[n]]);CACHE[n].set(k,item);
    if(!sdb){persistLocal(n);return;}
    try{await sdb.collection(n).doc(k).set(JSON.parse(JSON.stringify(item)));}
    catch(e){alert('تعذّر الحفظ في القاعدة المشتركة: '+(e&&e.message||e));throw e;}
}
async function deleteStoreData(n,key){CACHE[n].delete(dk(key));persistLocal(n);if(sdb)await sdb.collection(n).doc(dk(key)).delete();}
async function clearStore(n){for(const k of [...CACHE[n].keys()])await deleteStoreData(n,k);}

// ===== بدائل alert/confirm/prompt (غير مدعومة في الصفحات المنشورة) =====
function appDialog(msg,o={}){return new Promise(res=>{
    const ov=document.createElement('div');ov.className='no-print';ov.style.cssText='position:fixed;inset:0;background:#0006;z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px';
    const bx=document.createElement('div');bx.style.cssText='background:#fff;border-radius:12px;padding:18px;max-width:420px;width:100%;direction:rtl;font-family:Tajawal,sans-serif;color:#1f2937';
    const p=document.createElement('p');p.style.cssText='white-space:pre-wrap;margin-bottom:12px;font-weight:700';p.textContent=msg;bx.appendChild(p);
    let inp;if(o.input){inp=document.createElement('input');inp.style.cssText='width:100%;border:1px solid #cbd5e1;border-radius:8px;padding:8px;margin-bottom:12px;user-select:text';bx.appendChild(inp);}
    const r=document.createElement('div');r.style.cssText='display:flex;gap:8px';
    const mk=(t,st,f)=>{const b=document.createElement('button');b.textContent=t;b.style.cssText='padding:8px 18px;border-radius:8px;font-weight:700;'+st;b.onclick=()=>{ov.remove();res(f());};r.appendChild(b);return b;};
    const ok=mk('موافق','background:#4f46e5;color:#fff',()=>o.input?inp.value:true);
    if(o.cancel)mk('إلغاء','background:#e5e7eb',()=>o.input?null:false);
    bx.appendChild(r);ov.appendChild(bx);document.body.appendChild(ov);(inp||ok).focus();
});}
window.alert=m=>{appDialog(String(m));};
const appConfirm=m=>appDialog(String(m),{cancel:true});
const appPrompt=m=>appDialog(String(m),{cancel:true,input:true});
