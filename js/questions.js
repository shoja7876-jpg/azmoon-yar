(async function(){
  let bank=AzmoonStorage.questions();
  if(!bank){try{const res=await fetch("data/questions.json");bank=(await res.json()).questions}catch(e){bank=[]}}
  const lesson=document.getElementById("lessonFilter"),chapter=document.getElementById("chapterFilter"),search=document.getElementById("searchFilter"),list=document.getElementById("questionList"),count=document.getElementById("questionCount");
  [...new Set(bank.map(q=>q.lesson))].sort().forEach(v=>lesson.add(new Option(v,v)));
  function refresh(){
    const text=search.value.trim();let result=bank.filter(q=>(!lesson.value||q.lesson===lesson.value)&&(!chapter.value||q.chapter===Number(chapter.value))&&(!text||q.question.includes(text)));
    count.textContent=`${AzmoonApp.persian(result.length)} سؤال`;
    list.innerHTML=result.length?result.map(q=>`<article class="question-card"><div class="question-card-head"><strong>${q.question}</strong><span class="tag">${q.lesson} | فصل ${AzmoonApp.persian(q.chapter)}</span></div><div class="options-list">${q.options.map((o,i)=>`<div class="option-view ${i===q.answer?"correct":""}">${AzmoonApp.persian(i+1)}. ${o}</div>`).join("")}</div><details><summary>پاسخ تشریحی</summary><div class="explanation">${q.explanation}</div></details></article>`).join(""):`<div class="empty">سؤالی با این فیلتر پیدا نشد.</div>`;
  }
  lesson.onchange=()=>{chapter.innerHTML='<option value="">همه فصل‌ها</option>';const chapters=[...new Set(bank.filter(q=>!lesson.value||q.lesson===lesson.value).map(q=>q.chapter))].sort((a,b)=>a-b);chapters.forEach(c=>chapter.add(new Option(`فصل ${AzmoonApp.persian(c)}`,c)));refresh()};
  chapter.onchange=refresh;search.oninput=refresh;lesson.onchange();refresh();
})();
