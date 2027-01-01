(async function(){
  if(!AzmoonApp.requireLogin())return;
  const escape=AzmoonApp.escapeHtml;
  let bank=AzmoonStorage.questions();
  if(!Array.isArray(bank)||bank.length===0){try{const response=await fetch("data/questions.json?v=3",{cache:"no-store"});if(!response.ok)throw new Error(`Question bank request failed (${response.status}).`);bank=(await response.json()).questions}catch{bank=[]}}
  const root=document.getElementById("examRoot"),params=new URLSearchParams(location.search);
  if(params.get("action")==="remediation"){
    const wrong=JSON.parse(sessionStorage.getItem("remediationIds")||"[]");
    const wrongQuestions=bank.filter(q=>wrong.includes(q.id));
    const lessons=[...new Set(wrongQuestions.map(q=>q.lesson))];
    const chapters=[...new Set(wrongQuestions.map(q=>q.chapter))];
    const pool=bank.filter(q=>lessons.includes(q.lesson)&&chapters.includes(q.chapter)&&!wrong.includes(q.id));
    const selected=AzmoonApp.shuffle(pool).slice(0,Math.min(10,pool.length));start(selected,{lesson:lessons.join("، "),chapters,remediation:true},0);
    return;
  }
  if(params.get("action")==="builder"||params.get("action")===null){renderBuilder()}
  function renderBuilder(){
    const lessons=[...new Set(bank.map(q=>q.lesson))].sort();
    root.innerHTML=`<section class="panel builder-card"><div class="section-heading"><div><span class="eyebrow">آزمون شخصی</span><h1>ساخت آزمون جدید</h1></div></div><form id="builderForm" class="builder-form"><label>درس<select id="buildLesson">${lessons.map(v=>`<option value="${escape(v)}">${escape(v)}</option>`).join("")}</select></label><label>تعداد سؤال<select id="buildCount"><option>5</option><option selected>10</option><option>15</option><option>20</option></select></label><div class="wide"><strong>فصل‌ها</strong><div class="chapter-checks" id="chapterChecks"></div></div><label class="wide">زمان‌سنج (دقیقه)<select id="buildTimer"><option value="0">بدون زمان‌سنج</option><option value="10">۱۰ دقیقه</option><option value="20">۲۰ دقیقه</option><option value="30">۳۰ دقیقه</option></select></label><button class="btn primary wide" type="submit">شروع آزمون</button></form></section>`;
    const lesson=document.getElementById("buildLesson"),checks=document.getElementById("chapterChecks");
    function updateChapters(){const chapters=[...new Set(bank.filter(q=>q.lesson===lesson.value).map(q=>q.chapter))].sort((a,b)=>a-b);checks.innerHTML=chapters.length?chapters.map(c=>`<label><input type="checkbox" value="${c}" checked> فصل ${AzmoonApp.persian(c)}</label>`).join(""):'<span class="muted">برای این درس سؤالی نیست.</span>'}
    lesson.onchange=updateChapters;updateChapters();
    document.getElementById("builderForm").onsubmit=e=>{e.preventDefault();const chapters=[...checks.querySelectorAll("input:checked")].map(x=>Number(x.value));if(!chapters.length){AzmoonApp.toast("حداقل یک فصل انتخاب کنید.","error");return}const pool=bank.filter(q=>q.lesson===lesson.value&&chapters.includes(q.chapter));const count=Math.min(Number(document.getElementById("buildCount").value),pool.length);if(!count){AzmoonApp.toast("برای این انتخاب سؤال کافی نیست.","error");return}start(AzmoonApp.shuffle(pool).slice(0,count),{lesson:lesson.value,chapters,timer:Number(document.getElementById("buildTimer").value)},0)};
  }
  function start(questions,meta,seconds){
    if(!questions.length){AzmoonApp.toast("سؤال مناسبی پیدا نشد.","error");return}
    const answers=Array(questions.length).fill(null),state={index:0};
    let remaining=meta.timer?meta.timer*60:0,interval;
    root.innerHTML=`<section class="exam-layout"><div class="exam-head"><h2>${escape(meta.lesson)}</h2>${meta.timer?`<div class="timer" id="timer"></div>`:`<div class="tag">بدون زمان</div>`}</div><div class="progress-track"><span id="progress"></span></div><div class="question-dots" id="dots"></div><article class="question-box"><div id="questionArea"></div></article></section>`;
    function render(){
      const q=questions[state.index];document.getElementById("progress").style.width=`${((state.index+1)/questions.length)*100}%`;
      document.getElementById("dots").innerHTML=questions.map((_,i)=>`<button type="button" class="${i===state.index?"current":""} ${answers[i]!=null?"answered":""}" data-i="${i}">${AzmoonApp.persian(i+1)}</button>`).join("");
      document.querySelectorAll("#dots button").forEach(b=>b.onclick=()=>{state.index=Number(b.dataset.i);render()});
      document.getElementById("questionArea").innerHTML=`<div class="tag">فصل ${AzmoonApp.persian(q.chapter)} | سؤال ${AzmoonApp.persian(state.index+1)} از ${AzmoonApp.persian(questions.length)}</div><h3 class="question-title">${escape(q.question)}</h3><div class="answer-list">${q.options.map((o,i)=>`<label class="answer-option"><input type="radio" name="answer" value="${i}" ${answers[state.index]===i?"checked":""}><span>${escape(o)}</span></label>`).join("")}</div><div class="exam-nav"><button class="btn ghost" id="prevBtn" ${state.index===0?"disabled":""}>سؤال قبلی</button>${state.index===questions.length-1?'<button class="btn primary" id="finishBtn">پایان آزمون</button>':'<button class="btn primary" id="nextBtn">سؤال بعدی</button>'}</div>`;
      document.querySelectorAll('input[name="answer"]').forEach(input=>input.onchange=()=>{answers[state.index]=Number(input.value);render()});
      if(document.getElementById("prevBtn"))document.getElementById("prevBtn").onclick=()=>{state.index--;render()};
      if(document.getElementById("nextBtn"))document.getElementById("nextBtn").onclick=()=>{state.index++;render()};
      if(document.getElementById("finishBtn"))document.getElementById("finishBtn").onclick=finish;
    }
    function updateTimer(){const m=Math.floor(remaining/60),s=remaining%60;document.getElementById("timer").textContent=`${AzmoonApp.persian(String(m).padStart(2,"0"))}:${AzmoonApp.persian(String(s).padStart(2,"0"))}`;if(remaining<=0){clearInterval(interval);finish()}else remaining--}
    function finish(){if(!confirm("آزمون تمام شود؟ پاسخ‌های انتخاب‌شده ثبت می‌شوند."))return;if(interval)clearInterval(interval);const payload=questions.map((q,i)=>({...q,selected:answers[i]}));sessionStorage.setItem("currentResult",JSON.stringify({questions:payload,meta,ended:Date.now()}));location.href="result.html"}
    render();if(meta.timer){updateTimer();interval=setInterval(updateTimer,1000)}
  }
})();
