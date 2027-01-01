(async function () {
  if (!AzmoonApp.requireLogin()) return;
  const body = document.getElementById("historyBody");
  let results;
  try {
    results = await AzmoonCloud.results();
  } catch (error) {
    if (!AzmoonCloud.current()) {
      location.href = "login.html";
      return;
    }
    results = AzmoonCloud.getCachedResults();
    AzmoonApp.toast(error.message, "error");
  }
  const escape = AzmoonApp.escapeHtml;
  body.innerHTML = results.length ? results.map((result, index) => `
    <tr>
      <td><strong>${escape(result.lesson)}</strong></td>
      <td>${new Date(result.date).toLocaleDateString("fa-IR")}</td>
      <td>${AzmoonApp.persian(result.count)}</td>
      <td>${AzmoonApp.persian(result.correct)} / ${AzmoonApp.persian(result.wrong)}</td>
      <td><strong>${AzmoonApp.persian(result.percent)}٪</strong><small class="muted">${result.syncStatus === "synced" ? " همگام" : " در انتظار"}</small></td>
      <td><button class="icon-btn view-result" data-i="${index}">دیدن نتیجه</button></td>
    </tr>`).join("") : '<tr><td colspan="6" class="empty">هنوز آزمونی ثبت نشده است.</td></tr>';
  document.querySelectorAll(".view-result").forEach(button => button.onclick = () => {
    sessionStorage.setItem("historyResult", JSON.stringify(results[Number(button.dataset.i)]));
    location.href = "result.html";
  });
})();
