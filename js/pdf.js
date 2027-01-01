(function(){
  window.AzmoonPDF={
    open(result){
      const type=prompt("نوع PDF را وارد کنید:\nبدون پاسخنامه = 1\nهمراه پاسخنامه = 2\nهمراه پاسخ تشریحی = 3","3");
      if(!["1","2","3"].includes(type))return;
      const qs=result.questionDetails||result.questions||[];
      const mode=Number(type);
      const base=location.pathname.replace(/[^/]*$/,"");
      const html=`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>${result.lesson} - آزمون‌یار</title><style>@page{size:A4;margin:12mm}@font-face{font-family:"Vazirmatn";src:url("${location.origin}${base}css/fonts/Vazirmatn-Regular.woff2") format("woff2");font-weight:400}@font-face{font-family:"Vazirmatn";src:url("${location.origin}${base}css/fonts/Vazirmatn-Bold.woff2") format("woff2");font-weight:600 900}body{font-family:"Vazirmatn","Segoe UI",Tahoma,sans-serif;direction:rtl;font-size:14px;line-height:1.8}h1{text-align:center}.logo{display:block;width:150px;height:auto;margin:0 auto}.meta{border-bottom:2px solid #20C7B5;padding-bottom:8px}.q{break-inside:avoid;border-bottom:1px solid #ddd;padding:10px 0}.options{margin-right:18px}.answer{color:#168f80}.explanation{background:#f4f4f4;padding:8px}@media print{button{display:none}}</style></head><body><button onclick="window.print()">چاپ / ذخیره PDF</button><img class="logo" src="${location.origin}${base}assets/azmoon-yar-logo.png" alt="لوگوی آزمون‌یار"><h1>آزمون‌یار</h1><div class="meta"><strong>درس:</strong> ${result.lesson}<br><strong>فصل‌های آزمون:</strong> ${(result.chapters||[]).map(c=>c).join("، ")}</div>${qs.map((q,i)=>`<section class="q"><strong>${i+1}. ${q.question}</strong><div class="options">${q.options.map((o,j)=>`<div>${j+1}. ${o}</div>`).join("")}</div>${mode>=2?`<div class="answer">پاسخ صحیح: ${q.options[q.answer]}</div>`:""}${mode>=3?`<div class="explanation">${q.explanation}</div>`:""}</section>`).join("")}</body></html>`;
      const win=window.open("","_blank");win.document.write(html);win.document.close();
    }
  };
})();
