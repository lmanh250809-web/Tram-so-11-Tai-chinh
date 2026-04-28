(function(){
  "use strict";
  // ---------- UTILS ----------
  const formatVND = (v) => new Intl.NumberFormat('vi-VN', {style:'currency', currency:'VND', maximumFractionDigits:0}).format(v);
  const parseNumberFromCurrency = (str) => parseInt(str.replace(/[^\d]/g, ''), 10) || 0;
  const formatNumberWithDots = (num) => num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const formatCurrencyWithSuffix = (num) => formatNumberWithDots(num) + ' VND';
  const getVal = (el) => parseNumberFromCurrency(el.value);

  // ----- CURRENCY INPUT SETUP (CHỈ CẬP NHẬT SỐ LIỆU KHI BLUR) -----
  function setupCurrencyInput(el) {
    let raw = parseNumberFromCurrency(el.value);
    const refresh = () => {
      if (document.activeElement === el) {
        el.value = raw === 0 ? '' : raw.toString();
      } else {
        el.value = raw === 0 ? '' : formatCurrencyWithSuffix(raw);
      }
    };
    el.addEventListener('input', (e) => {
      const cursor = el.selectionStart;
      const oldLen = el.value.length;
      raw = parseNumberFromCurrency(el.value);
      if (document.activeElement === el) {
        el.value = raw === 0 ? '' : raw.toString();
      } else {
        el.value = raw === 0 ? '' : formatCurrencyWithSuffix(raw);
      }
      const newLen = el.value.length;
      const newCursor = cursor + (newLen - oldLen);
      el.setSelectionRange(Math.max(0, newCursor), Math.max(0, newCursor));
      // Khi đang gõ (focus), chỉ cập nhật text hiển thị (nếu cần), không vẽ lại biểu đồ
      if (document.activeElement === el) {
        if (el.closest('#financeTab')) App.ExpenseTracker.updateDisplay();
      }
    });
    el.addEventListener('focus', () => {
      raw = parseNumberFromCurrency(el.value);
      el.value = raw === 0 ? '' : raw.toString();
      el.setSelectionRange(el.value.length, el.value.length);
    });
    el.addEventListener('blur', () => {
      raw = parseNumberFromCurrency(el.value);
      el.value = raw === 0 ? '' : formatCurrencyWithSuffix(raw);
      // Khi blur: cập nhật đầy đủ và vẽ lại biểu đồ
      if (el.closest('#dashboardTab')) App.Dashboard.updateAll();
      if (el.closest('#financeTab')) App.ExpenseTracker.update();
    });
    refresh();
  }

  // ----- SIDEBAR & TAB SWITCHING (CHỈ sửa selector để không bắt nút popup) -----
  const sidebarBtns = document.querySelectorAll('.sidebar-btn[data-tab]');
  const tabContents = document.querySelectorAll('.tab-content');
  function switchTab(tabId) {
    sidebarBtns.forEach(b => b.classList.remove('active'));
    document.querySelector(`[data-tab="${tabId}"]`).classList.add('active');
    tabContents.forEach(tc => tc.classList.remove('active'));
    document.getElementById(tabId + 'Tab').classList.add('active');
    setTimeout(() => {
      if (tabId === 'dashboard') {
        if (App.Dashboard.mainChart) App.Dashboard.mainChart.resize();
        if (App.Dashboard.scenarioChart) App.Dashboard.scenarioChart.resize();
      }
      if (tabId === 'finance') {
        App.ExpenseTracker.renderChart();
      }
    }, 200);
    if (tabId === 'finance') App.ExpenseTracker.update();
  }
  sidebarBtns.forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

  // ----- INIT -----
  document.querySelectorAll('.currency-input').forEach(setupCurrencyInput);
  document.getElementById('currentDate').textContent = new Date().toLocaleDateString('vi-VN', {year:'numeric', month:'long', day:'numeric'});
  document.getElementById('currentDateFinance').textContent = new Date().toLocaleDateString('vi-VN', {year:'numeric', month:'long', day:'numeric'});

  // ========== APP MODULES ==========
  const App = {};

  // ========== DASHBOARD MODULE (ĐÃ NÂNG CẤP SCENARIO) ==========
  App.Dashboard = (function(){
    const targetInput = document.getElementById('target');
    const monthlySaveInput = document.getElementById('monthlySave');
    const interestRateInput = document.getElementById('interestRate');
    const monthsInput = document.getElementById('months');
    const inflationInput = document.getElementById('inflationRate');
    const bankSelect = document.getElementById('bankSelect');
    const calcBtn = document.getElementById('calculateBtn');
    const reverseCalcBtn = document.getElementById('reverseCalcBtn');
    const applyReverseBtn = document.getElementById('applyReverseBtn');
    const compoundFVSpan = document.getElementById('compoundFV');
    const inflatedTargetSpan = document.getElementById('inflatedTarget');
    const progressPercentSpan = document.getElementById('progressPercent');
    const progressFillDiv = document.getElementById('progressFill');
    const bankComparisonContainer = document.getElementById('bankComparisonContainer');
    const timelineContainer = document.getElementById('timelineContainer');
    const levelIcon = document.getElementById('levelIcon');
    const levelTitle = document.getElementById('levelTitle');
    const levelDesc = document.getElementById('levelDesc');
    const levelProgressFill = document.getElementById('levelProgressFill');
    const gamificationMessageDiv = document.getElementById('gamificationMessage');
    const reverseResultText = document.getElementById('reverseResultText');
    const chartInsight = document.getElementById('chartInsight');
    const validationMsg = document.getElementById('validationMessage');
    const mainBody = document.getElementById('mainBody');
    const inputCard = document.getElementById('inputCard');
    const statsCard = document.getElementById('statsCard');
    const chartCard = document.getElementById('chartCard');
    const whatIfRate = document.getElementById('whatIfRate');
    const whatIfInf = document.getElementById('whatIfInf');
    const whatIfSave = document.getElementById('whatIfSave');
    const whatIfRateVal = document.getElementById('whatIfRateVal');
    const whatIfInfVal = document.getElementById('whatIfInfVal');
    const whatIfSaveVal = document.getElementById('whatIfSaveVal');
    const whatIfInsight = document.getElementById('whatIfInsight');
    // Các element mới cho scenario
    const volatilitySelect = document.getElementById('volatilitySelect');
    const scenarioSummary = document.getElementById('scenarioSummary');
    const scenarioInsight = document.getElementById('scenarioInsight');
    const ctxMain = document.getElementById('savingsChart').getContext('2d');
    const ctxScenario = document.getElementById('scenarioChart').getContext('2d');
    let mainChart, scenarioChart;

    const computeCompoundFV = (P, rate, months) => { const r = rate/100/12; return r===0 ? P*months : P * ((Math.pow(1+r, months)-1)/r); };
    const computeInflatedTarget = (target, infl, months) => target * Math.pow(1+infl/100, months/12);
    const computeRequiredMonthly = (FV, rate, months) => { const r = rate/100/12; return r===0 ? FV/months : FV * r / (Math.pow(1+r, months)-1); };
    const forceBlurAll = () => document.querySelectorAll('.currency-input').forEach(i => i.blur());

    function updateMainChart(P, annualRate, inflation) {
      const target = getVal(targetInput) || 200000000;
      const months = parseFloat(monthsInput.value) || 48;
      const inflatedTarget = computeInflatedTarget(target, inflation, months);
      const compoundFV = computeCompoundFV(P, annualRate, months);
      const simpleSum = P * months;
      const progress = inflatedTarget>0 ? (compoundFV/inflatedTarget)*100 : 0;
      const progressClamped = Math.min(progress, 100);
      const isAchieved = progressClamped >= 100;

      if (isAchieved) {
        mainBody.classList.add('achieved'); inputCard.classList.add('achieved-card'); statsCard.classList.add('achieved-card'); chartCard.classList.add('achieved-card');
      } else {
        mainBody.classList.remove('achieved'); inputCard.classList.remove('achieved-card'); statsCard.classList.remove('achieved-card'); chartCard.classList.remove('achieved-card');
      }

      compoundFVSpan.textContent = formatVND(compoundFV);
      inflatedTargetSpan.textContent = formatVND(inflatedTarget);
      progressPercentSpan.textContent = progressClamped.toFixed(1)+'%';
      progressFillDiv.style.width = progressClamped+'%';

      let level = progressClamped>=100 ? 3 : (progressClamped>=50 ? 2 : 1);
      levelIcon.textContent = level===1 ? '💰' : (level===2 ? '📈' : '🏆');
      levelTitle.textContent = `Level ${level} · ${level===1?'Bắt đầu':(level===2?'Vững bước':'Hoàn thành!')}`;
      levelProgressFill.style.width = Math.min(progressClamped, 100)+'%';
      gamificationMessageDiv.innerHTML = isAchieved ? '<div class="toast-congrats"><i class="fas fa-crown"></i> Chúc mừng! Đạt mục tiêu!</div>' : '';

      const labels = [], simpleData = [], compoundData = [], targetLine = [];
      const monthlyRate = annualRate / 100 / 12;
      for (let i = 0; i <= months; i++) {
        labels.push(i.toString()); simpleData.push(P * i);
        compoundData.push(monthlyRate===0 ? P*i : P*((Math.pow(1+monthlyRate, i)-1)/monthlyRate));
        targetLine.push(inflatedTarget);
      }
      if (mainChart) mainChart.destroy();
      mainChart = new Chart(ctxMain, {
        type: 'line', data: { labels, datasets: [
          { label: 'Tiền gốc (CSC)', data: simpleData, borderColor: '#b0c7db', borderDash: [5,3], pointRadius: 2, fill: false, tension: 0.2 },
          { label: 'Vùng chênh lệch', data: compoundData, borderWidth: 0, backgroundColor: 'rgba(30, 111, 159, 0.12)', fill: '-1', pointRadius: 0, tension: 0.2 },
          { label: 'Lãi kép (CSN)', data: compoundData, borderColor: '#1e6f9f', borderWidth: 4, pointRadius: 3, pointBackgroundColor: '#1e6f9f', tension: 0.25, fill: false },
          { label: 'Mục tiêu (sau LP)', data: targetLine, borderColor: '#e74c3c', borderWidth: 2.5, borderDash: [8,6], pointRadius: 0, fill: false }
        ] },
        options: {
          responsive: true, animation: { duration: 800 },
          plugins: {
            tooltip: {
              callbacks: {
                title: (items) => `Tháng ${items[0].label}`,
                label: (ctx) => {
                  const i = ctx.dataIndex; const csc = simpleData[i]; const csn = compoundData[i];
                  if (ctx.dataset.label.includes('CSN')) return [`Tiền gốc: ${formatVND(csc)}`, `Lãi kép: ${formatVND(csn)}`, `Chênh lệch: ${formatVND(csn - csc)}`];
                  if (ctx.dataset.label.includes('CSC')) return `Tiền gốc: ${formatVND(csc)}`;
                  if (ctx.dataset.label.includes('Mục tiêu')) return `Mục tiêu: ${formatVND(inflatedTarget)}`;
                  return '';
                }
              }
            },
            legend: { labels: { filter: (item) => item.text !== 'Vùng chênh lệch' } }
          },
          scales: { x: { ticks: { callback: (val, idx) => (idx % 6 === 0 || idx === labels.length-1) ? labels[idx] : '' } }, y: { ticks: { callback: (v) => v>=1e9 ? (v/1e9).toFixed(1)+' tỷ' : (v>=1e6 ? (v/1e6).toFixed(1)+' triệu' : v) } } }
        }
      });

      const achieveMonth = (() => { const r = annualRate/100/12; if (r===0) return inflatedTarget/P; const rhs = 1 + inflatedTarget * r / P; return rhs>0 ? Math.ceil(Math.log(rhs)/Math.log(1+r)) : null; })();
      let insight = `✨ Sau ${months} tháng, lãi kép giúp bạn tăng thêm ${formatVND(compoundFV - simpleSum)} so với tiền gốc. `;
      if (achieveMonth && achieveMonth <= months) insight += `🎯 Đạt mục tiêu vào tháng ${achieveMonth}. `;
      else if (achieveMonth) insight += `⏳ Cần ${achieveMonth} tháng để đạt mục tiêu (trễ ${achieveMonth - months} tháng). `;
      insight += isAchieved ? '🎉 Chúc mừng!' : '📌 Hãy điều chỉnh kế hoạch.';
      chartInsight.innerHTML = insight;

      updateBankComparison(P, annualRate, months);
      updateTimeline(P, annualRate, months);
    }

    function updateBankComparison(P, rate, months) {
      const banks = [ { name: "BIDV", rate: 6.0 }, { name: "Agribank", rate: 5.8 }, { name: "VietinBank", rate: 6.2 }, { name: "ABBank", rate: 7.0 }, { name: "Vietcombank", rate: 6.0 }, { name: "Techcombank", rate: 6.8 }, { name: "MB Bank", rate: 7.2 } ];
      bankComparisonContainer.innerHTML = banks.map(b => `<div class="bank-compact"><span><i class="fas fa-university"></i> ${b.name} (${b.rate}%)</span><strong>${formatVND(computeCompoundFV(P, b.rate, months))}</strong></div>`).join('');
    }

    function updateTimeline(P, rate, months) {
      const milestones = [0.25,0.5,0.75,1].map(m => Math.round(m*months)).filter((v,i,a)=> v>0 && a.indexOf(v)===i);
      timelineContainer.innerHTML = milestones.map(m => `<div class="timeline-item"><div class="timeline-marker"></div><span>Tháng ${m}: ${formatVND(computeCompoundFV(P, rate, m))}</span></div>`).join('') || '<div class="timeline-item">Chưa có dữ liệu</div>';
    }

    function updateWhatIf() {
      const P = parseFloat(whatIfSave.value) || 3500000;
      const rate = parseFloat(whatIfRate.value) || 6.8;
      const infl = parseFloat(whatIfInf.value) || 3.2;
      const months = parseFloat(monthsInput.value) || 48;
      const target = getVal(targetInput) || 200000000;
      const fv = computeCompoundFV(P, rate, months);
      const targetInf = computeInflatedTarget(target, infl, months);
      const diff = fv - targetInf;
      const achieveMonth = (() => { const r = rate/100/12; if (r===0) return targetInf/P; const rhs = 1 + targetInf * r / P; return rhs>0 ? Math.ceil(Math.log(rhs)/Math.log(1+r)) : null; })();
      let msg = `Với LS ${rate}%, LP ${infl}%, TK ${formatVND(P)}: `;
      if (diff >= 0) msg += `đạt mục tiêu, dư ${formatVND(diff)}. `;
      else msg += `thiếu ${formatVND(-diff)}. `;
      if (achieveMonth && achieveMonth <= months) msg += `Đạt vào tháng ${achieveMonth}.`;
      else if (achieveMonth) msg += `Cần ${achieveMonth} tháng để đạt (trễ ${achieveMonth - months} tháng).`;
      whatIfInsight.innerText = msg;
      updateMainChart(P, rate, infl);
    }

    // HÀM MỚI: updateScenarioChart (không tham số)
    function updateScenarioChart() {
      const P = getVal(monthlySaveInput);
      if (!P) return;
      const months = parseFloat(monthsInput.value) || 1;
      const baseRate = parseFloat(interestRateInput.value) || 0;
      const inflation = parseFloat(inflationInput.value) || 0;
      const target = getVal(targetInput);
      if (!target) return;

      const volatility = parseFloat(volatilitySelect.value) / 100; // 0.01, 0.02, 0.03

      // Lãi suất các kịch bản
      const rates = {
        pessimistic: Math.max(0, baseRate - volatility * 100), // %
        base: baseRate,
        optimistic: baseRate + volatility * 100
      };

      const labels = [];
      const datasets = { pessimistic: [], base: [], optimistic: [] };

      // Mục tiêu sau lạm phát
      const realTarget = computeInflatedTarget(target, inflation, months);

      for (let i = 0; i <= months; i++) {
        labels.push(i.toString());
        datasets.pessimistic.push(computeCompoundFV(P, rates.pessimistic, i));
        datasets.base.push(computeCompoundFV(P, rates.base, i));
        datasets.optimistic.push(computeCompoundFV(P, rates.optimistic, i));
      }

      // Vẽ biểu đồ
      if (scenarioChart) scenarioChart.destroy();
      scenarioChart = new Chart(ctxScenario, {
        type: 'line',
        data: {
          labels,
          datasets: [
            { label: `Bi quan (${rates.pessimistic}%)`, data: datasets.pessimistic, borderColor: '#e74c3c', borderWidth: 2, tension: 0.2 },
            { label: `Trung bình (${rates.base}%)`, data: datasets.base, borderColor: '#3498db', borderWidth: 3, tension: 0.2 },
            { label: `Lạc quan (${rates.optimistic}%)`, data: datasets.optimistic, borderColor: '#2ecc71', borderWidth: 2, tension: 0.2 },
            { label: 'Mục tiêu (sau LP)', data: new Array(labels.length).fill(realTarget), borderColor: '#f39c12', borderDash: [8,6], borderWidth: 2, pointRadius: 0 }
          ]
        },
        options: {
          responsive: true,
          plugins: {
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  const val = ctx.raw;
                  const realVal = val / Math.pow(1 + inflation/100, ctx.dataIndex/12);
                  return [
                    `Danh nghĩa: ${formatVND(val)}`,
                    `Thực tế: ${formatVND(realVal)}`
                  ];
                }
              }
            }
          },
          scales: {
            y: {
              ticks: {
                callback: (v) => v>=1e9 ? (v/1e9).toFixed(1)+' tỷ' : (v>=1e6 ? (v/1e6).toFixed(1)+' triệu' : v)
              }
            }
          }
        }
      });

      // Bảng tổng hợp
      const results = [
        { name: 'Bi quan', rate: rates.pessimistic, fv: datasets.pessimistic[months], color: '#e74c3c' },
        { name: 'Trung bình', rate: rates.base, fv: datasets.base[months], color: '#3498db' },
        { name: 'Lạc quan', rate: rates.optimistic, fv: datasets.optimistic[months], color: '#2ecc71' }
      ];

      let summaryHTML = `<table class="scenario-table">
        <tr><th>Kịch bản</th><th>Lãi suất</th><th>Số tiền cuối kỳ</th><th>Giá trị thực</th><th>Đạt mục tiêu</th><th>Thời gian đạt</th></tr>`;
      let insightText = '';

      results.forEach(r => {
        const realFV = r.fv / Math.pow(1 + inflation/100, months/12);
        const achieved = r.fv >= realTarget;
        const achieveMonth = (() => {
          const rRate = r.rate / 100 / 12;
          if (rRate === 0) return realTarget / P;
          const rhs = 1 + realTarget * rRate / P;
          return rhs > 0 ? Math.ceil(Math.log(rhs) / Math.log(1 + rRate)) : null;
        })();

        const achieveText = achieved ? '✅' : '❌';
        const monthText = (achieveMonth && achieveMonth <= months) ? `Tháng ${achieveMonth}` : (achieveMonth ? `Cần ${achieveMonth} tháng` : 'Không đạt');

        summaryHTML += `<tr>
          <td style="color:${r.color}; font-weight:600;">${r.name}</td>
          <td>${r.rate}%</td>
          <td>${formatVND(r.fv)}</td>
          <td>${formatVND(realFV)}</td>
          <td class="${achieved ? 'achieved' : 'not-achieved'}">${achieveText}</td>
          <td>${monthText}</td>
        </tr>`;

        if (achieved) {
          insightText += `🌟 Kịch bản ${r.name}: Đạt mục tiêu, dư ${formatVND(r.fv - realTarget)}. `;
        } else {
          const extraNeeded = computeRequiredMonthly(realTarget, r.rate, months) - P;
          insightText += `⚠️ Kịch bản ${r.name}: Thiếu ${formatVND(realTarget - r.fv)}. Cần gửi thêm ${formatVND(extraNeeded)}/tháng. `;
        }
      });

      summaryHTML += '</table>';
      scenarioSummary.innerHTML = summaryHTML;
      scenarioInsight.innerHTML = insightText || 'Vui lòng nhập đầy đủ thông tin.';
    }

    function updateAll() {
      forceBlurAll();
      const target = getVal(targetInput), P = getVal(monthlySaveInput), annualRate = parseFloat(interestRateInput.value)||0;
      const months = parseFloat(monthsInput.value)||1, inflation = parseFloat(inflationInput.value)||0;
      if (!target||target<=0||!P||P<=0||months<1) { validationMsg.textContent = '⚠️ Vui lòng nhập đầy đủ.'; return; }
      validationMsg.textContent = '';
      whatIfRate.value = annualRate; whatIfInf.value = inflation; whatIfSave.value = P;
      whatIfRateVal.textContent = annualRate.toFixed(1)+'%'; whatIfInfVal.textContent = inflation.toFixed(1)+'%'; whatIfSaveVal.textContent = formatNumberWithDots(P);
      updateMainChart(P, annualRate, inflation);
      updateScenarioChart(); // gọi mới
    }

    function performReverse() {
      forceBlurAll();
      const target = getVal(targetInput), rate = parseFloat(interestRateInput.value)||0, months = parseFloat(monthsInput.value)||1;
      if (!target||target<=0||months<1) return;
      const pmt = computeRequiredMonthly(target, rate, months);
      reverseResultText.textContent = `Bạn cần tiết kiệm: ${formatVND(pmt)}`;
      applyReverseBtn.style.display = 'inline-block';
      applyReverseBtn.onclick = () => { monthlySaveInput.value = formatCurrencyWithSuffix(Math.round(pmt)); monthlySaveInput.dispatchEvent(new Event('input')); monthlySaveInput.blur(); updateAll(); };
    }

    // Event listeners
    calcBtn.addEventListener('click', (e) => { e.preventDefault(); updateAll(); });
    reverseCalcBtn.addEventListener('click', (e) => { e.preventDefault(); performReverse(); });
    bankSelect.addEventListener('change', () => { interestRateInput.value = bankSelect.value; updateAll(); });
    // XÓA sự kiện scenario-btn cũ
    // document.querySelectorAll('.scenario-btn').forEach(...)  // không còn nữa
    volatilitySelect.addEventListener('change', () => updateScenarioChart());
    whatIfRate.addEventListener('input', ()=> { whatIfRateVal.textContent = whatIfRate.value+'%'; updateWhatIf(); });
    whatIfInf.addEventListener('input', ()=> { whatIfInfVal.textContent = whatIfInf.value+'%'; updateWhatIf(); });
    whatIfSave.addEventListener('input', ()=> { whatIfSaveVal.textContent = formatNumberWithDots(whatIfSave.value); updateWhatIf(); });
    monthsInput.addEventListener('input', function() { if (this.value < 1) this.value = 1; });
    interestRateInput.addEventListener('input', function() { if (this.value < 0) this.value = 0; });
    inflationInput.addEventListener('input', function() { if (this.value < 0) this.value = 0; });

    window.autoUpdate = updateAll;
    return { updateAll, mainChart, scenarioChart, updateMainChart };
  })();

  // ========== EXPENSE TRACKER MODULE (ĐÃ THÊM LƯU TRỮ THÁNG) ==========
  App.ExpenseTracker = (function(){
    const salaryInput = document.getElementById('salaryInput');
    const bonusInput = document.getElementById('bonusInput');
    const extraInput = document.getElementById('extraInput');
    const foodInput = document.getElementById('foodInput');
    const utilityInput = document.getElementById('utilityInput');
    const rentInput = document.getElementById('rentInput');
    const studyInput = document.getElementById('studyInput');
    const entertainmentInput = document.getElementById('entertainmentInput');
    const emergencyInput = document.getElementById('emergencyInput');
    const totalIncomeDisplay = document.getElementById('totalIncomeDisplay');
    const totalExpenseDisplay = document.getElementById('totalExpenseDisplay');
    const netBalanceDisplay = document.getElementById('netBalanceDisplay');
    const expenseInsight = document.getElementById('expenseInsight');
    const ctxPie = document.getElementById('expensePieChart').getContext('2d');
    let expensePieChart;

    // Các phần tử mới cho lưu trữ tháng
    const monthSelector = document.getElementById('expenseMonthSelector');
    const saveMonthBtn = document.getElementById('saveMonthBtn');
    const loadMonthBtn = document.getElementById('loadMonthBtn');
    const resetMonthBtn = document.getElementById('resetMonthBtn');
    const demoExpenseBtn = document.getElementById('demoExpenseBtn');
    const ctxBar = document.getElementById('monthlyBarChart').getContext('2d');
    let monthlyBarChart;

    function getData() {
      const salary = parseNumberFromCurrency(salaryInput.value);
      const bonus = parseNumberFromCurrency(bonusInput.value);
      const extra = parseNumberFromCurrency(extraInput.value);
      const food = parseNumberFromCurrency(foodInput.value);
      const utility = parseNumberFromCurrency(utilityInput.value);
      const rent = parseNumberFromCurrency(rentInput.value);
      const study = parseNumberFromCurrency(studyInput.value);
      const entertainment = parseNumberFromCurrency(entertainmentInput.value);
      const emergency = parseNumberFromCurrency(emergencyInput.value);
      const totalIncome = salary + bonus + extra;
      const essential = food + utility + rent + study;
      const personal = entertainment;
      const totalExpense = essential + personal + emergency;
      return { totalIncome, totalExpense, essential, personal, emergency, net: totalIncome - totalExpense };
    }

    function updateDisplay() {
      const d = getData();
      totalIncomeDisplay.textContent = formatVND(d.totalIncome);
      totalExpenseDisplay.textContent = formatVND(d.totalExpense);
      netBalanceDisplay.textContent = formatVND(d.net);
    }

    function renderChart() {
      const d = getData();
      if (expensePieChart) expensePieChart.destroy();
      if (document.getElementById('financeTab').classList.contains('active') && (d.essential + d.personal + d.emergency > 0)) {
        expensePieChart = new Chart(ctxPie, {
          type:'pie',
          data:{ labels:['Thiết yếu','Giải trí & cá nhân','Dự phòng'], datasets:[{ data:[d.essential, d.personal, d.emergency], backgroundColor:['#3498db','#e67e22','#e74c3c'] }] },
          options: { responsive: true, maintainAspectRatio: true }
        });
      }
    }

    function update() {
      updateDisplay();
      renderChart();
      const d = getData();
      let insight = '';
      const targetSave = getVal(document.getElementById('monthlySave')) || 0;
      if (d.totalIncome > 0 && d.essential > d.totalIncome * 0.6) insight += '⚠️ Chi tiêu thiết yếu >60% thu nhập. ';
      if (d.totalIncome > 0 && d.personal > d.totalIncome * 0.3) insight += '⚠️ Giải trí & cá nhân >30% thu nhập. ';
      if (d.emergency > d.totalIncome * 0.1) insight += '🚨 Dự phòng & phát sinh cao! ';
      if (d.net < targetSave) insight += `📌 Số dư thấp hơn mục tiêu tiết kiệm ${formatVND(targetSave)}. `;
      else insight += '✅ Số dư đủ đáp ứng mục tiêu tiết kiệm. ';
      expenseInsight.textContent = insight || '✨ Chi tiêu hợp lý.';
    }

    // --- CÁC HÀM MỚI CHO LƯU TRỮ THÁNG ---
    function getSavedMonths() {
      const months = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key.startsWith('expense_')) {
          months.push(key.replace('expense_', ''));
        }
      }
      return months.sort();
    }

    function renderMonthlyChart() {
      const months = getSavedMonths();
      const incomes = [];
      const expenses = [];

      months.forEach(month => {
        const data = JSON.parse(localStorage.getItem(`expense_${month}`));
        const income = parseNumberFromCurrency(data.salary) + parseNumberFromCurrency(data.bonus) + parseNumberFromCurrency(data.extra);
        const expense = parseNumberFromCurrency(data.food) + parseNumberFromCurrency(data.utility) + parseNumberFromCurrency(data.rent) + parseNumberFromCurrency(data.study) + parseNumberFromCurrency(data.entertainment) + parseNumberFromCurrency(data.emergency);
        incomes.push(income);
        expenses.push(expense);
      });

      if (monthlyBarChart) monthlyBarChart.destroy();
      if (months.length > 0) {
        monthlyBarChart = new Chart(ctxBar, {
          type: 'bar',
          data: {
            labels: months,
            datasets: [
              { label: 'Thu nhập', data: incomes, backgroundColor: '#2ecc71' },
              { label: 'Chi tiêu', data: expenses, backgroundColor: '#e74c3c' }
            ]
          },
          options: {
            responsive: true,
            scales: {
              y: {
                ticks: {
                  callback: (v) => v>=1e6 ? (v/1e6).toFixed(1)+'M' : v
                }
              }
            }
          }
        });
      }
    }

    function saveCurrentMonth() {
      const month = monthSelector.value;
      if (!month) {
        alert('Vui lòng chọn tháng');
        return;
      }
      const data = {
        salary: salaryInput.value,
        bonus: bonusInput.value,
        extra: extraInput.value,
        food: foodInput.value,
        utility: utilityInput.value,
        rent: rentInput.value,
        study: studyInput.value,
        entertainment: entertainmentInput.value,
        emergency: emergencyInput.value
      };
      localStorage.setItem(`expense_${month}`, JSON.stringify(data));
      alert(`Đã lưu tháng ${month}`);
      renderMonthlyChart();
    }

    function loadSelectedMonth() {
      const month = monthSelector.value;
      if (!month) {
        alert('Vui lòng chọn tháng');
        return;
      }
      const saved = localStorage.getItem(`expense_${month}`);
      if (saved) {
        const data = JSON.parse(saved);
        salaryInput.value = data.salary;
        bonusInput.value = data.bonus;
        extraInput.value = data.extra;
        foodInput.value = data.food;
        utilityInput.value = data.utility;
        rentInput.value = data.rent;
        studyInput.value = data.study;
        entertainmentInput.value = data.entertainment;
        emergencyInput.value = data.emergency;
        // Kích hoạt sự kiện input để cập nhật hiển thị
        document.querySelectorAll('#salaryInput, #bonusInput, #extraInput, #foodInput, #utilityInput, #rentInput, #studyInput, #entertainmentInput, #emergencyInput')
          .forEach(i => i.dispatchEvent(new Event('input', { bubbles: true })));
        update();
      } else {
        alert('Không có dữ liệu cho tháng này');
      }
    }

    function resetMonthInputs() {
      document.querySelectorAll('#salaryInput, #bonusInput, #extraInput, #foodInput, #utilityInput, #rentInput, #studyInput, #entertainmentInput, #emergencyInput')
        .forEach(i => i.value = '');
      update();
    }

    function fillDemoData() {
      salaryInput.value = '10.000.000 VND';
      bonusInput.value = '2.000.000 VND';
      extraInput.value = '500.000 VND';
      foodInput.value = '3.000.000 VND';
      utilityInput.value = '1.000.000 VND';
      rentInput.value = '2.000.000 VND';
      studyInput.value = '1.500.000 VND';
      entertainmentInput.value = '1.000.000 VND';
      emergencyInput.value = '500.000 VND';
      document.querySelectorAll('#salaryInput, #bonusInput, #extraInput, #foodInput, #utilityInput, #rentInput, #studyInput, #entertainmentInput, #emergencyInput')
        .forEach(i => i.dispatchEvent(new Event('input', { bubbles: true })));
      update();
    }

    // Gắn sự kiện
    saveMonthBtn.addEventListener('click', saveCurrentMonth);
    loadMonthBtn.addEventListener('click', loadSelectedMonth);
    resetMonthBtn.addEventListener('click', resetMonthInputs);
    demoExpenseBtn.addEventListener('click', fillDemoData);

    // Vẽ biểu đồ cột khi khởi tạo
    renderMonthlyChart();

    return { update, updateDisplay, renderChart };
  })();

  // ========== ONBOARDING TOUR (GIỮ NGUYÊN) ==========
  App.Tour = (function(){
    const TOUR_KEY = 'financial_dashboard_tour_done';
    const tourOverlay = document.getElementById('tourOverlay');
    const tourTooltip = document.getElementById('tourTooltip');
    const steps = [
      { selector: '#target', title: '🎯 Mục tiêu tài chính', desc: 'Nhập số tiền bạn muốn đạt được.' },
      { selector: '#monthlySave', title: '💰 Tiết kiệm hàng tháng', desc: 'Số tiền bạn có thể để dành mỗi tháng.' },
      { selector: '#calculateBtn', title: '🚀 Cập nhật kế hoạch', desc: 'Nhấn để hệ thống tính toán lãi kép.' },
      { selector: '#chartCard', title: '📈 Biểu đồ tăng trưởng', desc: 'Xem hành trình tích lũy của bạn.' }
    ];
    let currentStep = 0, originalOverflow = '';

    function positionTooltip(targetEl) {
      const rect = targetEl.getBoundingClientRect();
      const tooltipRect = tourTooltip.getBoundingClientRect();
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      let left = rect.left + rect.width / 2 - tooltipRect.width / 2;
      left = Math.max(12, Math.min(left, viewportW - tooltipRect.width - 12));
      let top = rect.bottom + 16;
      if (top + tooltipRect.height > viewportH - 20) top = rect.top - tooltipRect.height - 16;
      if (top < 20 || top + tooltipRect.height > viewportH - 20) top = Math.max(20, (viewportH - tooltipRect.height) / 2);
      tourTooltip.style.left = left + 'px';
      tourTooltip.style.top = top + 'px';
    }

    function endTour() {
      tourOverlay.style.display = 'none'; tourTooltip.style.display = 'none';
      document.querySelector('.tour-highlight')?.classList.remove('tour-highlight');
      document.body.style.overflow = originalOverflow;
      localStorage.setItem(TOUR_KEY, 'true');
    }

    function showStep(index) {
      document.querySelector('.tour-highlight')?.classList.remove('tour-highlight');
      if (index >= steps.length) { endTour(); return; }
      const step = steps[index], targetEl = document.querySelector(step.selector);
      if (!targetEl) { currentStep++; showStep(currentStep); return; }
      targetEl.classList.add('tour-highlight');
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const isLast = index === steps.length - 1;
      tourTooltip.innerHTML = `<h4><i class="fas fa-info-circle"></i> ${step.title}</h4><p>${step.desc}</p><div class="tour-buttons"><div style="display:flex; gap:8px;"><button class="tour-btn" id="tourPrev" ${index===0?'disabled':''}><i class="fas fa-chevron-left"></i> Trước</button><button class="tour-btn tour-btn-primary" id="tourNext">${isLast?'Hoàn tất':'Tiếp theo'}</button></div><button class="tour-btn tour-skip" id="tourSkip">Bỏ qua</button></div><div style="margin-top:16px; text-align:center;">${steps.map((_,i)=>`<span class="tour-dot ${i===index?'active':''}"></span>`).join('')}</div>`;
      tourTooltip.style.display = 'block';
      setTimeout(() => {
        positionTooltip(targetEl);
        document.getElementById('tourPrev')?.addEventListener('click', ()=> { if(currentStep>0) showStep(--currentStep); });
        document.getElementById('tourNext')?.addEventListener('click', ()=> { isLast ? endTour() : showStep(++currentStep); });
        document.getElementById('tourSkip')?.addEventListener('click', endTour);
      }, 30);
    }

    function startTour(ignoreStorage = false) {
      if (!ignoreStorage && localStorage.getItem(TOUR_KEY)) return;
      originalOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
      tourOverlay.style.display = 'block'; currentStep = 0; showStep(currentStep);
    }

    document.getElementById('helpButton').addEventListener('click', ()=> { localStorage.removeItem(TOUR_KEY); startTour(true); });
    window.addEventListener('load', ()=> { setTimeout(()=> startTour(false), 800); });
    window.addEventListener('resize', ()=> { const hl = document.querySelector('.tour-highlight'); if (hl && tourTooltip.style.display==='block') positionTooltip(hl); });
  })();

  // ========== CALCULATOR ==========
  App.Calculator = (function(){
    const calcPopup = document.getElementById('calcPopup');
    document.getElementById('calcToggleBtn').addEventListener('click', ()=> calcPopup.style.display = calcPopup.style.display === 'block' ? 'none' : 'block');
    let calcExpr = ''; const calcDisplay = document.getElementById('calcDisplay');
    document.querySelectorAll('.calc-btn').forEach(b => b.addEventListener('click', (e)=>{
      const val = e.target.dataset.val;
      if(val === 'C') { calcExpr = ''; calcDisplay.textContent = '0'; }
      else if(val === '=') { try { calcExpr = eval(calcExpr.replace(/×/g,'*').replace(/÷/g,'/')).toString(); } catch { calcExpr = 'Error'; } calcDisplay.textContent = calcExpr; }
      else if(val === '%') {
        if (calcExpr) {
          let trimmed = calcExpr.trim();
          const match = trimmed.match(/(\d+\.?\d*)$/);
          if (match) {
            const lastNumber = match[0];
            const numberValue = parseFloat(lastNumber);
            if (!isNaN(numberValue)) { calcExpr = trimmed.slice(0, -lastNumber.length) + (numberValue / 100); calcDisplay.textContent = calcExpr; }
          }
        }
      } else { calcExpr += val; calcDisplay.textContent = calcExpr; }
    }));
  })();

  // ========== MODAL POPUP (MỚI) ==========
  const modalOverlay = document.getElementById('modalOverlay');
  const modalContent = document.getElementById('modalContent');
  const modalClose = document.getElementById('modalClose');
  function openModal(title, html) {
    modalContent.innerHTML = `<h2>${title}</h2>${html}`;
    modalOverlay.classList.add('show');
    modalContent.querySelectorAll('.accordion-header').forEach(header => {
      header.addEventListener('click', () => header.parentElement.classList.toggle('open'));
    });
  }
  modalClose.addEventListener('click', () => modalOverlay.classList.remove('show'));
  modalOverlay.addEventListener('click', (e) => { if (e.target === modalOverlay) modalOverlay.classList.remove('show'); });

  document.getElementById('overviewBtn').addEventListener('click', () => {
    openModal('Tổng quan hệ thống', `
      <p><strong>Mục tiêu:</strong> Giúp người dùng hiểu và quản lý tài chính cá nhân một cách trực quan, dễ tiếp cận.</p>
      <h3>Chức năng chính</h3><ul style="padding-left:20px; color:#334155;"><li>Tính lãi kép (Cấp số nhân) và tiền gốc (Cấp số cộng)</li><li>Mô phỏng đa kịch bản lãi suất, lạm phát</li><li>So sánh lãi suất các ngân hàng</li><li>Sổ tay chi tiêu cá nhân</li><li>Hệ thống game hóa cấp độ</li><li>Máy tính tiện ích</li></ul>
      <h3>Ứng dụng thực tế</h3><p>Lập kế hoạch tiết kiệm dài hạn, quản lý chi tiêu hàng tháng, hiểu rõ tác động của lạm phát và lãi suất.</p>
    `);
  });

  document.getElementById('knowledgeBtn').addEventListener('click', () => {
    const items = [
      { title: '1. Lạm phát là gì?', body: `<p>👉 Lạm phát là hiện tượng giá cả hàng hóa tăng lên theo thời gian, khiến giá trị của tiền giảm đi.</p><p>👉 Hiểu đơn giản: Hôm nay 100.000 mua được nhiều, 5 năm sau mua được ít hơn.</p><p>👉 Ví dụ: Năm 2020: 1 ly trà sữa = 25k, Năm 2025: = 35k.</p><p>👉 Kết luận: Tiền không "mất đi", nhưng sức mua giảm.</p>` },
      { title: '2. Lãi suất là gì?', body: `<p>👉 Lãi suất là tỷ lệ % tiền bạn nhận được khi gửi tiền hoặc phải trả khi vay tiền.</p><p>👉 Ví dụ: Gửi 1 triệu với lãi suất 6%/năm → Sau 1 năm có 1.060.000.</p><p>👉 Lưu ý: Lãi suất không cố định, thay đổi theo ngân hàng, thời điểm, kinh tế.</p>` },
      { title: '3. Lãi suất của các ngân hàng là gì?', body: `<p>👉 Là mức % mà ngân hàng áp dụng khi trả lãi cho người gửi tiền hoặc thu lãi từ người vay.</p><p>⚠️ <strong style="color:#b45309;">Lưu ý quan trọng:</strong> Lãi suất ngân hàng KHÔNG cố định. Có thể thay đổi theo thời gian, ngân hàng, tình hình kinh tế.</p><p>📌 Khuyến nghị: Trước khi nhập lãi suất vào chương trình, hãy kiểm tra lãi suất mới nhất từ ngân hàng, chọn đúng loại (gửi tiết kiệm, không phải vay).</p>` },
      { title: '4. Lãi kép là gì?', body: `<p>👉 Lãi kép là "lãi sinh ra lãi" – lãi được cộng vào gốc để tiếp tục sinh lời.</p><p>👉 Công thức: <strong>FV = PV × (1 + r)^n</strong></p><p>👉 Ý nghĩa: Càng để lâu, tiền tăng càng nhanh (theo cấp số nhân).</p>` },
      { title: '5. Cấp số cộng (CSC)', body: `<p>👉 Dãy số mà mỗi số tăng thêm một lượng cố định. Ví dụ: 1, 3, 5, 7… (mỗi lần +2).</p><p>👉 Ứng dụng: Tiết kiệm đều mỗi tháng, tăng lương cố định.</p><p>👉 Ý nghĩa: Tăng chậm nhưng ổn định.</p>` },
      { title: '6. Cấp số nhân (CSN)', body: `<p>👉 Dãy số mà mỗi số gấp lên nhiều lần số trước. Ví dụ: 2, 4, 8, 16…</p><p>👉 Ứng dụng: Lãi kép, đầu tư dài hạn.</p><p>👉 Ý nghĩa: Tăng rất nhanh theo thời gian.</p>` },
      { title: '7. Tính ngược là gì?', body: `<p>👉 Là tìm số tiền ban đầu cần có khi bạn đã biết kết quả tương lai.</p><p>👉 Ví dụ: Muốn có 100 triệu sau 5 năm → Cần bắt đầu với bao nhiêu?</p><p>👉 Ý nghĩa: Giúp lập kế hoạch tài chính.</p>` },
      { title: '8. FV và PV là gì?', body: `<p>👉 <strong>PV (Present Value):</strong> Giá trị hiện tại (số tiền bạn có bây giờ).</p><p>👉 <strong>FV (Future Value):</strong> Giá trị tương lai (số tiền sau một thời gian).</p><p>👉 Ví dụ: PV = 10 triệu, FV sau 5 năm = 15 triệu.</p><p>👉 Ý nghĩa: Giúp hiểu tiền thay đổi theo thời gian.</p>` },
      { title: '9. Tại sao tiền tăng theo thời gian?', body: `<p>👉 Vì có lãi suất, lãi kép, tái đầu tư.</p><p>👉 Quan trọng nhất: <strong>Thời gian + lãi kép = tăng trưởng mạnh.</strong></p><p>👉 Hiểu đơn giản: Càng đầu tư sớm → càng có lợi.</p>` },
      { title: '10. Sai lầm tài chính thường gặp', body: `<p>❌ Không tiết kiệm sớm<br>❌ Để tiền "nằm yên" (không sinh lời)<br>❌ Không hiểu lạm phát<br>❌ Chi tiêu nhiều hơn thu nhập<br>❌ Không có mục tiêu tài chính</p><p>👉 Kết luận: Hiểu kiến thức tài chính giúp bạn quản lý tiền tốt hơn.</p>` }
    ];
    let html = '<div class="accordion">';
    items.forEach(item => html += `<div class="accordion-item"><button class="accordion-header">${item.title} <i class="fas fa-chevron-down"></i></button><div class="accordion-body">${item.body}</div></div>`);
    html += '</div>';
    openModal('Kiến thức tài chính', html);
  });

  // Khởi động
  setTimeout(()=> { if (document.getElementById('dashboardTab').classList.contains('active')) App.Dashboard.updateAll(); App.ExpenseTracker.update(); }, 100);
})();