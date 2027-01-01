(function () {
  const results = AzmoonStorage.results();
  const average = results.length
    ? Math.round(results.reduce((sum, result) => sum + Number(result.percent || 0), 0) / results.length)
    : 0;
  const correct = results.reduce((sum, result) => sum + Number(result.correct || 0), 0);
  const escape = AzmoonApp.escapeHtml;

  document.getElementById("statsGrid").innerHTML = `
    <div class="stat-card"><strong>${AzmoonApp.persian(results.length)}</strong><span>آزمون انجام‌شده</span></div>
    <div class="stat-card"><strong>${AzmoonApp.persian(average)}٪</strong><span>میانگین عملکرد</span></div>
    <div class="stat-card"><strong>${AzmoonApp.persian(correct)}</strong><span>پاسخ صحیح</span></div>
    <div class="stat-card"><strong>${results.length ? escape(results[0].lesson) : "—"}</strong><span>آخرین درس</span></div>`;

  document.getElementById("recentExams").innerHTML = results.length
    ? results.slice(0, 4).map(result => `
      <div class="question-card-head" style="padding:10px 0;border-bottom:1px solid var(--line)">
        <div><strong>${escape(result.lesson)}</strong><br><small class="muted">${new Date(result.date).toLocaleDateString("fa-IR")}</small></div>
        <strong>${AzmoonApp.persian(result.percent)}٪</strong>
      </div>`).join("")
    : '<div class="empty">هنوز آزمونی روی این دستگاه انجام نشده است.</div>';

  document.getElementById("remediationBtn").onclick = () => {
    const last = results[0];
    if (!last || !Array.isArray(last.wrongIds) || !last.wrongIds.length) {
      AzmoonApp.toast("ابتدا آزمونی با پاسخ اشتباه انجام بده.");
      return;
    }
    sessionStorage.setItem("remediationIds", JSON.stringify(last.wrongIds));
    location.href = "exam.html?action=remediation";
  };
})();
