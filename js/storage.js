(function(){
  const NS="azmoon-yar:";
  const Storage={
    get(key,fallback){try{return JSON.parse(localStorage.getItem(NS+key))??fallback}catch{return fallback}},
    set(key,value){localStorage.setItem(NS+key,JSON.stringify(value));return value},
    remove(key){localStorage.removeItem(NS+key)}
  };
  window.AzmoonStorage=Storage;
  Storage.results=()=>Storage.get("results",[]);
  Storage.saveResult=result=>{
    const results=Storage.results();
    if(!results.some(item=>item.id===result.id))results.unshift(result);
    Storage.set("results",results);
    return result;
  };
  Storage.clearResults=()=>Storage.set("results",[]);
  Storage.questions=()=>Storage.get("questions",null);
  Storage.saveQuestions=(questions)=>Storage.set("questions",questions);
})();
