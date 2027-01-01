(function(){
  window.AzmoonPDF={
    open(result){
      const type=prompt("نوع PDF را وارد کنید:\nبدون پاسخنامه = 1\nهمراه پاسخنامه = 2\nهمراه پاسخ تشریحی = 3","3");
      if(!["1","2","3"].includes(type))return;
      const qs=result.questionDetails||result.questions||[];
      const mode=Number(type);
      const html=`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>${result.lesson} - آزمون‌یار</title><style>@page{size:A4;margin:12mm}body{font-family:Tahoma,sans-serif;direction:rtl}h1{text-align:center}.meta{border-bottom:2px solid #20C7B5;padding-bottom:8px}.q{break-inside:avoid;border-bottom:1px solid #ddd;padding:10px 0}.options{margin-right:18px}.answer{color:#168f80}.explanation{background:#f4f4f4;padding:8px}@media print{button{display:none}}</style></head><body><button onclick="window.print()">چاپ / ذخیره PDF</button><h1>آزمون‌یار</h1><div class="meta"><strong>درس:</strong> ${result.lesson}<br><strong>فصل‌های آزمون:</strong> ${(result.chapters||[]).map(c=>c).join("، ")}</div>${qs.map((q,i)=>`<section class="q"><strong>${i+1}. ${q.question}</strong><div class="options">${q.options.map((o,j)=>`<div>${j+1}. ${o}</div>`).join("")}</div>${mode>=2?`<div class="answer">پاسخ صحیح: ${q.options[q.answer]}</div>`:""}${mode>=3?`<div class="explanation">${q.explanation}</div>`:""}</section>`).join("")}</body></html>`;
      const win=window.open("","_blank");win.document.write(html);win.document.close();
    }
  };
})();
