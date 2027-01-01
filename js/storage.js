(function(){
  const NS="azmoon-yar:";
  const Storage={
    get(key,fallback){try{return JSON.parse(localStorage.getItem(NS+key))??fallback}catch{return fallback}},
    set(key,value){localStorage.setItem(NS+key,JSON.stringify(value));return value},
    remove(key){localStorage.removeItem(NS+key)}
  };
  window.AzmoonStorage=Storage;
  const SESSION_NS="azmoon-yar:";
  Storage.users=()=>Storage.get("users",[]);
  Storage.current=()=>{try{return JSON.parse(sessionStorage.getItem(SESSION_NS+"currentUser")||"null")}catch{return null}};
  Storage.login=(user)=>sessionStorage.setItem(SESSION_NS+"currentUser",JSON.stringify(user));
  Storage.logout=()=>sessionStorage.removeItem(SESSION_NS+"currentUser");
  Storage.rememberUsername=username=>{
    if(typeof username==="string"&&username.trim())localStorage.setItem(SESSION_NS+"rememberedUsername",username.trim().toLowerCase());
  };
  Storage.rememberedUsername=()=>String(localStorage.getItem(SESSION_NS+"rememberedUsername")||"");
  Storage.forgetRememberedUsername=()=>localStorage.removeItem(SESSION_NS+"rememberedUsername");
  Storage.results=()=>Storage.get("results",[]);
  Storage.legacyResults=username=>Storage.results().filter(result=>result.username===username);
  Storage.replaceLegacyResults=(username,replacements)=>{
    const original=Storage.results();
    let index=0;
    const next=original.map(result=>result.username===username?(replacements[index++]||result):result);
    Storage.set("results",next);
    return next;
  };
  Storage.clearLegacyPassword=username=>{
    const users=Storage.users();
    const user=users.find(item=>item.username===username);
    if(!user)return false;
    delete user.password;
    Storage.set("users",users);
    return true;
  };
  Storage.accountResults=(userId)=>{
    try{return JSON.parse(localStorage.getItem(`${SESSION_NS}account:${userId}:results`)||"[]")}catch{return []}
  };
  Storage.saveAccountResults=(userId,results)=>localStorage.setItem(`${SESSION_NS}account:${userId}:results`,JSON.stringify(results));
  Storage.questions=()=>Storage.get("questions",null);
  Storage.saveQuestions=(questions)=>Storage.set("questions",questions);
})();
