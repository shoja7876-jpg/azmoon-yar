(async function () {
  if (!AzmoonApp.requireLogin()) return;
  const root = document.getElementById("resultRoot");
  const fromHistory = JSON.parse(sessionStorage.getItem("historyResult") || "null");
  const payload = fromHistory || JSON.parse(sessionStorage.getItem("currentResult") || "null");
  if (!payload) {
    root.innerHTML = '<div class="empty">نتیجه‌ای برای نمایش وجود ندارد.</div>';
    return;
  }

  const questions = payload.questions || payload.questionDetails || [];
  const correct = questions.filter(question => question.selected === question.answer).length;
  const wrong = questions.filter(question => question.selected != null && question.selected !== question.answer).length;
  const unanswered = questions.filter(question => question.selected == null).length;
  const total = questions.length;
  const percent = total ? Math.round(correct / total * 100) : 0;
  const meta = payload.meta || payload;
  const result = {
    id: payload.id || crypto.randomUUID(),
    lesson: meta.lesson || payload.lesson || "آزمون",
    chapters: meta.chapters || payload.chapters || [],
    date: Number(payload.ended || payload.date || Date.now()),
    count: total,
    correct,
    wrong,
    unanswered,
    percent,
    questionDetails: questions,
    wrongIds: questions.filter(question => question.selected != null && question.selected !== question.answer).map(question => question.id)
  };
  let savedResult = result;
  if (!fromHistory) {
    try {
      savedResult = await AzmoonCloud.saveResult(result);
    } catch (error) {
      AzmoonApp.toast(error.message, "error");
    }
  }
  sessionStorage.removeItem("historyResult");
  const escape = AzmoonApp.escapeHtml;
  root.innerHTML = `
    <div class="page-head no-print"><div><span class="eyebrow">نتیجهٔ آزمون</span><h1>${escape(result.lesson)}</h1></div>
      <div><button class="btn ghost no-print" id="pdfBtn">دریافت PDF</button><a class="btn primary no-print" href="dashboard.html">داشبورد</a></div>
    </div>
    <p id="resultSyncStatus" class="muted no-print" aria-live="polite"></p>
    <section class="print-only"><h1>آزمون‌یار - نتیجهٔ آزمون</h1><p>درس: ${escape(result.lesson)}</p></section>
    <section class="result-grid no-print"><div class="stat-card"><strong>${AzmoonApp.persian(correct)}</strong><span>پاسخ صحیح</span></div>
      <div class="stat-card"><strong>${AzmoonApp.persian(wrong)}</strong><span>پاسخ غلط</span></div>
      <div class="stat-card"><strong>${AzmoonApp.persian(unanswered)}</strong><span>بدون پاسخ</span></div></section>
    <div class="result-score no-print"><span>نمرهٔ عملکرد</span><strong>${AzmoonApp.persian(percent)}٪</strong></div>
    <section><h2 class="no-print">بررسی پاسخ‌ها</h2>${questions.map((question, index) => {
      const status = question.selected == null ? "بدون پاسخ" : question.selected === question.answer ? "درست" : "غلط";
      const cls = question.selected === question.answer ? "correct" : "wrong";
      const selected = question.selected == null ? "نداده‌اید" : question.options[question.selected];
      return `<article class="review-card ${cls}">
        <div class="question-card-head"><strong>${AzmoonApp.persian(index + 1)}. ${escape(question.question)}</strong><span class="tag">${status}</span></div>
        <p>پاسخ شما: <b>${escape(selected)}</b></p>
        <p>پاسخ صحیح: <b>${escape(question.options[question.answer])}</b></p>
        <div class="explanation">${escape(question.explanation)}</div>
      </article>`;
    }).join("")}</section>`;
  const syncStatus = document.getElementById("resultSyncStatus");
  if (syncStatus) syncStatus.textContent = fromHistory ? "" : savedResult.syncStatus === "synced" ? "نتیجه در حساب مشترک ذخیره شد." : "نتیجه روی این دستگاه نگه داشته شد و در انتظار همگام‌سازی است.";
  document.getElementById("pdfBtn").onclick = () => window.AzmoonPDF.open(result);
})();
