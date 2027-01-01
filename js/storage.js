(function(){
  const NS="azmoon-yar:";
  const Storage={
    get(key,fallback){try{return JSON.parse(localStorage.getItem(NS+key))??fallback}catch{return fallback}},
    set(key,value){localStorage.setItem(NS+key,JSON.stringify(value));return value},
    remove(key){localStorage.removeItem(NS+key)}
  };
  window.AzmoonStorage=Storage;
  Storage.users=()=>Storage.get("users",[]);
  Storage.saveUser=(user)=>{const users=Storage.users();const i=users.findIndex(x=>x.username===user.username);i>=0?users[i]=user:users.push(user);Storage.set("users",users)};
  Storage.current=()=>Storage.get("currentUser",null);
  Storage.login=(user)=>Storage.set("currentUser",user);
  Storage.logout=()=>Storage.remove("currentUser");
  Storage.results=()=>Storage.get("results",[]);
  Storage.saveResult=(result)=>{const results=Storage.results();results.unshift(result);Storage.set("results",results);return result};
  Storage.questions=()=>Storage.get("questions",null);
  Storage.saveQuestions=(questions)=>Storage.set("questions",questions);
})();
