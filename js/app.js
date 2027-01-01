(function(){
  const icon=document.createElement("link");icon.rel="icon";icon.type="image/png";icon.href="assets/azmoon-yar-logo.png";document.head.appendChild(icon);
  const path=location.pathname.split("/").pop()||"index.html";
  const current=window.AzmoonStorage.current();
  const top=document.getElementById("topbar");
  if(top){top.innerHTML=`<nav class="nav container"><a class="brand" href="index.html" aria-label="آزمون‌یار؛ صفحهٔ اصلی"><img class="brand-logo" src="assets/azmoon-yar-logo.png" alt="لوگوی آزمون‌یار" width="1360" height="1156"></a><div class="nav-links"><a class="${path==="index.html"?"active":""}" href="index.html">خانه</a><a class="${path==="dashboard.html"?"active":""}" href="dashboard.html">داشبورد</a><a class="${path==="questions.html"?"active":""}" href="questions.html">بانک سؤال</a>${current?.role==="admin"?`<a class="${path==="admin.html"?"active":""} nav-admin" href="admin.html">مدیریت</a>`:""}${current?`<button id="logoutTop" type="button">${current.displayName} | خروج</button>`:`<a href="login.html">ورود</a><a class="btn primary" href="register.html">ثبت‌نام</a>`}</div></nav>`;}
  const footer=document.getElementById("footer");if(footer)footer.textContent="آزمون‌یار | محیط تمرین دانش‌آموزان پایه هفتم";
  const logout=document.getElementById("logoutTop");if(logout)logout.onclick=()=>{AzmoonStorage.logout();location.href="index.html"};
  window.AzmoonApp={
    toast(message,type="info"){let el=document.querySelector(".toast");if(!el){el=document.createElement("div");el.className="toast";el.style.cssText="position:fixed;bottom:20px;left:20px;z-index:99;padding:12px 16px;border-radius:10px;background:#263238;color:white";document.body.append(el)}el.textContent=message;el.style.background=type==="error"?"#c94f5b":"#263238";setTimeout(()=>el.remove(),3000)},
    downloadJSON(data,name){const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();URL.revokeObjectURL(a.href)},
    requireLogin(){if(!AzmoonStorage.current()){location.href="login.html";return false}return true},
    shuffle(items){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a},
    persian(n){return String(n).replace(/\d/g,d=>"۰۱۲۳۴۵۶۷۸۹"[d])}
  };
})();
