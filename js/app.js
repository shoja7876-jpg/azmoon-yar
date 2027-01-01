(function(){
  const icon=document.createElement("link");icon.rel="icon";icon.href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='18' fill='%2320C7B5'/%3E%3Ctext x='32' y='44' text-anchor='middle' font-size='38' fill='white' font-family='Tahoma'%3E7%3C/text%3E%3C/svg%3E";document.head.appendChild(icon);
  const path=location.pathname.split("/").pop()||"index.html";
  const current=window.AzmoonStorage.current();
  const top=document.getElementById("topbar");
  if(top){top.innerHTML=`<nav class="nav container"><a class="brand" href="index.html"><span class="brand-mark">۷</span><span class="brand-name">آزمون‌یار</span></a><div class="nav-links"><a class="${path==="index.html"?"active":""}" href="index.html">خانه</a><a class="${path==="dashboard.html"?"active":""}" href="dashboard.html">داشبورد</a><a class="${path==="questions.html"?"active":""}" href="questions.html">بانک سؤال</a><a class="${path==="admin.html"?"active":""}" href="admin.html" class="nav-admin">مدیریت</a>${current?`<button id="logoutTop" type="button">${current.displayName} | خروج</button>`:`<a href="login.html">ورود</a><a class="btn primary" href="register.html">ثبت‌نام</a>`}</div></nav>`;}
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
