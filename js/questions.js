(async function () {
  const cachedBank = AzmoonStorage.questions();
  let bank;
  let offline = false;
  try {
    const response = await fetch("data/questions.json?v=5", { cache: "no-store" });
    if (!response.ok) throw new Error(`Question bank request failed (${response.status}).`);
    const data = await response.json();
    if (!Array.isArray(data.questions)) throw new Error("Question bank has an invalid structure.");
    bank = data.questions;
    AzmoonStorage.saveQuestions(bank);
  } catch (error) {
    console.error("Could not load the latest question bank.", error);
    if (Array.isArray(cachedBank) && cachedBank.length) {
      bank = cachedBank;
      offline = true;
    } else {
      bank = [];
    }
  }
  const lesson = document.getElementById("lessonFilter");
  const chapter = document.getElementById("chapterFilter");
  const search = document.getElementById("searchFilter");
  const list = document.getElementById("questionList");
  const count = document.getElementById("questionCount");
  const status = document.getElementById("bankStatus");
  const clear = document.getElementById("clearFilters");
  const escape = AzmoonApp.escapeHtml;
  const normalize = value => String(value ?? "")
    .toLocaleLowerCase("fa")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u200c\u200f\u0640]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (offline) status.textContent = "اتصال برقرار نشد؛ نسخهٔ ذخیره‌شدهٔ همین دستگاه نمایش داده می‌شود.";
  if (!bank.length) {
    count.textContent = "۰";
    status.textContent = "بانک سؤال بارگذاری نشد. اتصال اینترنت را بررسی و صفحه را دوباره بارگذاری کن.";
    list.innerHTML = '<div class="empty" role="status">فعلاً سؤالی برای نمایش در دسترس نیست.</div>';
    return;
  }
  [...new Set(bank.map(question => question.lesson))].sort().forEach(value => lesson.add(new Option(value, value)));

  function refresh() {
    const text = normalize(search.value);
    const filtered = bank.filter(question =>
      (!lesson.value || question.lesson === lesson.value) &&
      (!chapter.value || question.chapter === Number(chapter.value)) &&
      (!text || normalize([
        question.id,
        question.lesson,
        question.chapter,
        question.question,
        ...question.options,
        question.explanation
      ].join(" ")).includes(text))
    );
    count.textContent = `${AzmoonApp.persian(filtered.length)} از ${AzmoonApp.persian(bank.length)}`;
    list.innerHTML = filtered.length ? filtered.map(question => `
      <article class="question-card bank-question">
        <div class="question-card-head"><div class="bank-question-title"><span class="bank-question-id">${escape(question.id)}</span><strong>${escape(question.question)}</strong></div><span class="tag">${escape(question.lesson)} | فصل ${AzmoonApp.persian(question.chapter)}</span></div>
        <div class="options-list">${question.options.map((option, index) => `<div class="option-view ${index === question.answer ? "correct" : ""}">${AzmoonApp.persian(index + 1)}. ${escape(option)}</div>`).join("")}</div>
        <details><summary>دیدن پاسخ تشریحی</summary><div class="explanation">${escape(question.explanation)}</div></details>
      </article>`).join("") : '<div class="empty">سؤالی با این فیلتر پیدا نشد.</div>';
  }

  lesson.onchange = () => {
    chapter.replaceChildren(new Option("همه فصل‌ها", ""));
    const chapters = [...new Set(bank.filter(question => !lesson.value || question.lesson === lesson.value).map(question => question.chapter))].sort((a, b) => a - b);
    chapters.forEach(value => chapter.add(new Option(`فصل ${AzmoonApp.persian(value)}`, value)));
    chapter.disabled = chapters.length === 0;
    refresh();
  };
  chapter.onchange = refresh;
  search.oninput = refresh;
  clear.onclick = () => {
    search.value = "";
    lesson.value = "";
    lesson.onchange();
    search.focus();
  };
  lesson.onchange();
})();
