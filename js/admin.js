(async function(){
  const config=window.AZMOON_ADMIN_CONFIG;
  if(!config||config.baseUrl.includes("REPLACE_WITH_")){
    document.getElementById("adminList").innerHTML='<div class="notice">پنل مدیریت تا راه‌اندازی Cloudflare Access و URL سرویس مدیر فعال نیست.</div>';
    document.getElementById("questionForm").hidden=true;
    return;
  }
  async function adminRequest(path,options={}){
    const response=await fetch(config.baseUrl.replace(/\/+$/,"")+path,{...options,credentials:"include",headers:{"Content-Type":"application/json",...(options.headers||{})},cache:"no-store"});
    let data;
    try{data=await response.json()}catch{throw new Error("پاسخ سرویس مدیر قابل خواندن نیست.")}
    if(!response.ok){if(response.status===401||response.status===403)throw new Error("نشست مدیر مجاز نیست؛ دوباره وارد شوید.");throw new Error(data.message||"درخواست مدیریت ناموفق بود.");}
    return data;
  }
  try{await adminRequest(config.sessionPath)}catch(error){AzmoonApp.toast(error.message,"error");document.getElementById("adminList").innerHTML=`<div class="notice">${AzmoonApp.escapeHtml(error.message)}</div>`;document.getElementById("questionForm").hidden=true;return}
  let bank=AzmoonStorage.questions();
  if(!Array.isArray(bank)||bank.length===0){try{const data=await adminRequest(config.questionsPath);bank=data.questions||[]}catch{bank=[]}}
  const form=document.getElementById("questionForm"),search=document.getElementById("adminSearch"),lesson=document.getElementById("adminLesson"),chapter=document.getElementById("adminChapter"),list=document.getElementById("adminList");
  const escape=AzmoonApp.escapeHtml;
  async function save(){
    const data=await adminRequest(config.questionsPath,{method:"PUT",body:JSON.stringify({questions:bank})});
    AzmoonStorage.saveQuestions(bank);
    return data;
  }
  function renderFilters(){const lv=lesson.value,cv=chapter.value;lesson.innerHTML='<option value="">همه درس‌ها</option>'+[...new Set(bank.map(q=>q.lesson))].sort().map(v=>`<option value="${escape(v)}" ${v===lv?"selected":""}>${escape(v)}</option>`).join("");chapter.innerHTML='<option value="">همه فصل‌ها</option>'+[...new Set(bank.filter(q=>!lv||q.lesson===lv).map(q=>q.chapter))].sort((a,b)=>a-b).map(c=>`<option value="${c}" ${String(c)===cv?"selected":""}>فصل ${AzmoonApp.persian(c)}</option>`).join("")}
  function render(){
    renderFilters();const text=search.value.trim(),result=bank.filter(q=>(!lesson.value||q.lesson===lesson.value)&&(!chapter.value||q.chapter===Number(chapter.value))&&(!text||(q.id+" "+q.question+" "+q.lesson).includes(text)));
    document.getElementById("adminCount").textContent=`${AzmoonApp.persian(result.length)} سؤال`;
    list.innerHTML=result.length?result.map(q=>`<article class="question-card"><div class="question-card-head"><div><span class="tag">${escape(q.id)}</span> <strong>${escape(q.question)}</strong></div><div><button class="icon-btn edit-q" data-id="${escape(q.id)}">ویرایش</button> <button class="icon-btn danger-btn delete-q" data-id="${escape(q.id)}">حذف</button></div></div><p class="muted">${escape(q.lesson)} - فصل ${AzmoonApp.persian(q.chapter)}</p></article>`).join(""):'<div class="empty">سؤالی برای نمایش نیست.</div>';
    document.querySelectorAll(".edit-q").forEach(b=>b.onclick=()=>edit(b.dataset.id));document.querySelectorAll(".delete-q").forEach(b=>b.onclick=()=>remove(b.dataset.id));
  }
  function edit(id){const q=bank.find(x=>x.id===id);if(!q)return;form.elements.id.value=q.id;form.elements.idText.value=q.id;form.elements.lesson.value=q.lesson;form.elements.chapter.value=q.chapter;form.elements.question.value=q.question;form.elements.options.value=q.options.join("\n");form.elements.answer.value=q.answer;form.elements.explanation.value=q.explanation;document.getElementById("formTitle").textContent="ویرایش سؤال";document.getElementById("cancelEdit").hidden=false}
  function remove(id){if(!confirm("این سؤال حذف شود؟"))return;bank=bank.filter(q=>q.id!==id);save().then(()=>render()).catch(error=>AzmoonApp.toast(error.message,"error"))}
  form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form),id=f.get("idText").trim(),original=f.get("id").trim(),options=f.get("options").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(options.length<2||options.length>4){AzmoonApp.toast("بین ۲ تا ۴ گزینه وارد کنید.","error");return}if(bank.some(q=>q.id===id&&q.id!==original)){AzmoonApp.toast("شناسه تکراری است.","error");return}const q={id,lesson:f.get("lesson").trim(),chapter:Number(f.get("chapter")),question:f.get("question").trim(),options,answer:Number(f.get("answer")),explanation:f.get("explanation").trim()};if(original){const i=bank.findIndex(x=>x.id===original);bank[i]=q}else bank.push(q);try{await save();form.reset();form.elements.id.value="";document.getElementById("formTitle").textContent="افزودن سؤال";document.getElementById("cancelEdit").hidden=true;AzmoonApp.toast("سؤال در مخزن ذخیره شد.");render()}catch(error){AzmoonApp.toast(error.message,"error")}};
  document.getElementById("cancelEdit").onclick=()=>{form.reset();form.elements.id.value="";document.getElementById("formTitle").textContent="افزودن سؤال";document.getElementById("cancelEdit").hidden=true};
  search.oninput=render;lesson.onchange=()=>{chapter.value="";render};chapter.onchange=render;
  document.getElementById("exportBtn").onclick=()=>AzmoonApp.downloadJSON({questions:bank},"questions.json");
  document.getElementById("importBtn").onclick=()=>document.getElementById("questionFile").click();
  document.getElementById("questionFile").onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    try{
      const data=JSON.parse(await file.text());const imported=data.questions;
      if(!Array.isArray(imported)||imported.some(q=>!q||typeof q.id!=="string"||!/^Q[0-9A-Za-z]+$/.test(q.id)||typeof q.lesson!=="string"||!q.lesson.trim()||!Number.isInteger(q.chapter)||q.chapter<1||typeof q.question!=="string"||!q.question.trim()||!Array.isArray(q.options)||q.options.length<2||q.options.length>4||!Number.isInteger(q.answer)||q.answer<0||q.answer>=q.options.length||typeof q.explanation!=="string"))throw Error();
      const ids=imported.map(q=>q.id);if(new Set(ids).size!==ids.length)throw Error("duplicate");
      bank=imported;await save();render();AzmoonApp.toast("بانک سؤال وارد شد.");
    }catch(err){AzmoonApp.toast(err.message==="duplicate"?"شناسه‌های تکراری وجود دارد.":"فرمت فایل معتبر نیست.","error")}finally{e.target.value=""};
  };
  document.getElementById("backupBtn").onclick=()=>AzmoonApp.downloadJSON({questions:bank,exportedAt:new Date().toISOString()},"azmoon-yar-backup.json");
  document.getElementById("restoreBtn").onclick=()=>document.getElementById("backupFile").click();
  document.getElementById("backupFile").onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    try{
      const data=JSON.parse(await file.text());
      if(!Array.isArray(data.questions))throw Error("فرمت فایل پشتیبان معتبر نیست.");
      if(!confirm("بانک سؤال فعلی با فایل پشتیبان جایگزین شود؟"))return;
      bank=data.questions;
      await save();
      AzmoonApp.toast("بازیابی بانک سؤال انجام شد.");
      render();
    }catch(error){AzmoonApp.toast(error.message||"فایل پشتیبان معتبر نیست.","error")}finally{e.target.value=""};
  };
  render();
})();
