(function(){
  if(!AzmoonApp.requireLogin())return;
  const user=AzmoonStorage.current(),body=document.getElementById("historyBody");
  const results=AzmoonStorage.results().filter(r=>r.username===user.username);
  body.innerHTML=results.length?results.map((r,i)=>`<tr><td><strong>${r.lesson}</strong></td><td>${new Date(r.date).toLocaleDateString("fa-IR")}</td><td>${AzmoonApp.persian(r.count)}</td><td>${AzmoonApp.persian(r.correct)} / ${AzmoonApp.persian(r.wrong)}</td><td><strong>${AzmoonApp.persian(r.percent)}٪</strong></td><td><button class="icon-btn view-result" data-i="${i}">دیدن نتیجه</button></td></tr>`).join(""):`<tr><td colspan="6" class="empty">هنوز آزمونی ثبت نشده است.</td></tr>`;
  document.querySelectorAll(".view-result").forEach(b=>b.onclick=()=>{sessionStorage.setItem("historyResult",JSON.stringify(results[Number(b.dataset.i)]));location.href="result.html"});
})();
