(async function () {
  let bank = AzmoonStorage.questions();
  if (!Array.isArray(bank) || bank.length === 0) {
    try {
      const response = await fetch("data/questions.json?v=3", { cache: "no-store" });
      if (!response.ok) throw new Error(`Question bank request failed (${response.status}).`);
      bank = (await response.json()).questions;
    } catch (error) {
      console.error("Could not load the question bank.", error);
      bank = [];
    }
  }
  const lesson = document.getElementById("lessonFilter");
  const chapter = document.getElementById("chapterFilter");
  const search = document.getElementById("searchFilter");
  const list = document.getElementById("questionList");
  const count = document.getElementById("questionCount");
  const escape = AzmoonApp.escapeHtml;
  [...new Set(bank.map(question => question.lesson))].sort().forEach(value => lesson.add(new Option(value, value)));

  function refresh() {
    const text = search.value.trim();
    const filtered = bank.filter(question =>
      (!lesson.value || question.lesson === lesson.value) &&
      (!chapter.value || question.chapter === Number(chapter.value)) &&
      (!text || question.question.includes(text))
    );
    count.textContent = `${AzmoonApp.persian(filtered.length)} سؤال`;
    list.innerHTML = filtered.length ? filtered.map(question => `
      <article class="question-card">
        <div class="question-card-head"><strong>${escape(question.question)}</strong><span class="tag">${escape(question.lesson)} | فصل ${AzmoonApp.persian(question.chapter)}</span></div>
        <div class="options-list">${question.options.map((option, index) => `<div class="option-view ${index === question.answer ? "correct" : ""}">${AzmoonApp.persian(index + 1)}. ${escape(option)}</div>`).join("")}</div>
        <details><summary>پاسخ تشریحی</summary><div class="explanation">${escape(question.explanation)}</div></details>
      </article>`).join("") : '<div class="empty">سؤالی با این فیلتر پیدا نشد.</div>';
  }

  lesson.onchange = () => {
    chapter.replaceChildren(new Option("همه فصل‌ها", ""));
    const chapters = [...new Set(bank.filter(question => !lesson.value || question.lesson === lesson.value).map(question => question.chapter))].sort((a, b) => a - b);
    chapters.forEach(value => chapter.add(new Option(`فصل ${AzmoonApp.persian(value)}`, value)));
    refresh();
  };
  chapter.onchange = refresh;
  search.oninput = refresh;
  lesson.onchange();
})();
