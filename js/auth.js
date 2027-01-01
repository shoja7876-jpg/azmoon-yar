(function(){
  const adminUsername="shoja-m";
  document.querySelectorAll("[data-password-toggle]").forEach(button=>button.addEventListener("click",()=>{
    const input=document.getElementById(button.dataset.passwordToggle);
    if(!input)return;
    const showing=input.type==="password";
    input.type=showing?"text":"password";
    button.textContent=showing?"پنهان":"نمایش";
    button.setAttribute("aria-label",showing?"پنهان کردن رمز عبور":"نمایش رمز عبور");
    button.setAttribute("aria-pressed",String(showing));
  }));
  const reg=document.getElementById("registerForm");
  if(reg)reg.addEventListener("submit",e=>{
    e.preventDefault();const f=new FormData(reg);const username=f.get("username").trim().toLowerCase();const user={displayName:f.get("displayName").trim(),username,password:f.get("password"),role:username===adminUsername?"admin":"student"};
    if(AzmoonStorage.users().some(u=>u.username===user.username)){AzmoonApp.toast("این نام کاربری قبلاً استفاده شده است.","error");return}
    AzmoonStorage.saveUser(user);AzmoonStorage.login({displayName:user.displayName,username:user.username,role:user.role});location.href="dashboard.html";
  });
  const login=document.getElementById("loginForm");
  if(login)login.addEventListener("submit",e=>{
    e.preventDefault();const f=new FormData(login);const username=f.get("username").trim().toLowerCase();const password=f.get("password");
    const user=AzmoonStorage.users().find(u=>u.username===username&&u.password===password);
    if(!user){AzmoonApp.toast("نام کاربری یا رمز عبور اشتباه است.","error");return}
    AzmoonStorage.login({displayName:user.displayName,username:user.username,role:user.username===adminUsername?"admin":user.role||"student"});location.href="dashboard.html";
  });
  if(location.pathname.endsWith("dashboard.html")){
    if(!AzmoonApp.requireLogin())return;
    const user=AzmoonStorage.current();document.getElementById("welcomeTitle").textContent=`سلام ${user.displayName}!`;
    const results=AzmoonStorage.results().filter(r=>r.username===user.username);
    const avg=results.length?Math.round(results.reduce((s,r)=>s+r.percent,0)/results.length):0;
    document.getElementById("statsGrid").innerHTML=`<div class="stat-card"><strong>${AzmoonApp.persian(results.length)}</strong><span>آزمون انجام‌شده</span></div><div class="stat-card"><strong>${AzmoonApp.persian(avg)}٪</strong><span>میانگین عملکرد</span></div><div class="stat-card"><strong>${AzmoonApp.persian(results.reduce((s,r)=>s+r.correct,0))}</strong><span>پاسخ صحیح</span></div><div class="stat-card"><strong>${AzmoonApp.persian(results.length?results[0].lesson:"—")}</strong><span>آخرین درس</span></div>`;
    document.getElementById("recentExams").innerHTML=results.length?results.slice(0,4).map(r=>`<div class="question-card-head" style="padding:10px 0;border-bottom:1px solid var(--line)"><div><strong>${r.lesson}</strong><br><small class="muted">${new Date(r.date).toLocaleDateString("fa-IR")}</small></div><strong>${AzmoonApp.persian(r.percent)}٪</strong></div>`).join(""):`<div class="empty">هنوز آزمونی انجام نداده‌ای.</div>`;
    document.getElementById("remediationBtn").onclick=()=>{const last=results[0];if(!last||!last.wrongIds?.length){AzmoonApp.toast("ابتدا آزمونی با پاسخ اشتباه انجام بده.");return}sessionStorage.setItem("remediationIds",JSON.stringify(last.wrongIds));location.href="exam.html?action=remediation"};
  }
})();
