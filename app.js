// ==========================================
// ตั้งค่าลิงก์ Google Apps Script Web App URL
// ==========================================
const API_URL = 'https://script.google.com/macros/s/AKfycbx3lpPcUaw1k4kzqrBIyt3CpHMCPUFp_9_P8Vur8mw8wiMsPzlHeLA3olMQQWX2rb-NTw/exec';

let state = {
  settings: {
    school_name: 'โรงเรียนเศรษฐบุตรบำเพ็ญ',
    class_name: 'ม.ปลาย ห้อง 9',
    initial_balance: 0
  },
  students: [],
  topics: [],
  transactions: [],
  expenses: [],
  isTreasurer: false,
  password: '',
  activeTab: 'dashboard',
  dashPeriod: 'today',
  collectFilter: 'unpaid',
  individualRecordStatus: 'paid', // 'paid' | 'unpaid'
  reportRange: 'week', // 'week' | 'month' | 'all' | 'custom'
  selectedForBatch: {} // { student_id: amount }
};

document.addEventListener('DOMContentLoaded', () => {
  const today = getTodayStr();
  document.getElementById('collectDateInput').value = today;
  const week = getWeekRange(today);
  document.getElementById('repStartDate').value = week.start;
  document.getElementById('repEndDate').value = week.end;

  const savedPwd = sessionStorage.getItem('treasurer_pwd');
  if (savedPwd) {
    state.isTreasurer = true;
    state.password = savedPwd;
  }

  renderNav();
  updateAuthUI();
  fetchAllData();
});

// ==========================================
// การเชื่อมต่อ API (Google Apps Script)
// ==========================================
async function fetchAllData(showToast = false) {
  setLoading(true);
  try {
    const res = await fetch(API_URL);
    const json = await res.json();
    if (!json.success) throw new Error(json.message);

    applyData(json.data);
    if (showToast) {
      Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'อัปเดตข้อมูลแล้ว', showConfirmButton: false, timer: 1500 });
    }
  } catch (err) {
    Swal.fire('เชื่อมต่อไม่สำเร็จ', 'กรุณาตรวจสอบลิงก์ API_URL หรือการตั้งค่า Deploy', 'error');
    console.error(err);
  } finally {
    setLoading(false);
  }
}

async function postAPI(payload) {
  setLoading(true);
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...payload, password: state.password })
    });
    const json = await res.json();
    if (!json.success) {
      Swal.fire('ไม่สำเร็จ', json.message || 'เกิดข้อผิดพลาด', 'error');
      return false;
    }
    if (json.data) applyData(json.data);
    return true;
  } catch (err) {
    Swal.fire('เกิดข้อผิดพลาด', 'ไม่สามารถส่งข้อมูลไปยังเซิร์ฟเวอร์ได้', 'error');
    console.error(err);
    return false;
  } finally {
    setLoading(false);
  }
}

function applyData(data) {
  state.settings = {
    school_name: 'โรงเรียนเศรษฐบุตรบำเพ็ญ',
    class_name: 'ม.ปลาย ห้อง 9',
    initial_balance: 0,
    ...(data.settings || {})
  };
  state.students = data.students || [];
  state.topics = data.topics || [];
  state.transactions = (data.transactions || []).map(tx => ({
    ...tx,
    status: tx.status || 'paid'
  }));
  state.expenses = data.expenses || [];

  document.getElementById('headerClassName').textContent = `เงินห้อง ${state.settings.class_name}`;
  updateAuthUI();
  populateTopicDropdown();
  renderAll();
}

function renderAll() {
  renderDashboard();
  renderReport();
  renderExpenses();
  if (state.isTreasurer) {
    renderCollectList();
    renderTopics();
    renderStudentList();
  }
  lucide.createIcons();
}

// ==========================================
// ระบบล็อกอินเหรัญญิก & สลับ Tab
// ==========================================
async function handleAuthClick() {
  if (state.isTreasurer) {
    const res = await Swal.fire({
      title: 'ออกจากโหมดเหรัญญิก?',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'ออกจากระบบ',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#60A5FA'
    });
    if (res.isConfirmed) {
      state.isTreasurer = false;
      state.password = '';
      sessionStorage.removeItem('treasurer_pwd');
      updateAuthUI();
      renderNav();
      switchTab('dashboard');
    }
    return;
  }

  const { value: pwd } = await Swal.fire({
    title: 'เข้าสู่ระบบเหรัญญิก',
    input: 'password',
    inputPlaceholder: 'กรอกรหัสผ่าน...',
    confirmButtonText: 'เข้าสู่ระบบ',
    cancelButtonText: 'ยกเลิก',
    showCancelButton: true,
    confirmButtonColor: '#60A5FA'
  });

  if (pwd) {
    state.password = pwd;
    const ok = await postAPI({ action: 'login', password: pwd });
    if (ok) {
      state.isTreasurer = true;
      sessionStorage.setItem('treasurer_pwd', pwd);
      updateAuthUI();
      renderNav();
      renderAll();
      Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'เข้าสู่โหมดเหรัญญิกแล้ว', showConfirmButton: false, timer: 1800 });
    } else {
      state.password = '';
    }
  }
}

function updateAuthUI() {
  const btn = document.getElementById('authBtn');
  const badge = document.getElementById('headerRoleBadge');
  const addExpBtn = document.getElementById('btnAddExpense');

  if (state.isTreasurer) {
    btn.innerHTML = `<i data-lucide="log-out" class="w-3.5 h-3.5"></i><span>ออก</span>`;
    btn.className = 'flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition';
    badge.textContent = `โหมดเหรัญญิก • ${state.settings.school_name}`;
    badge.className = 'text-[11px] text-emerald-600 font-medium leading-tight';
    addExpBtn.classList.remove('hidden');
    addExpBtn.classList.add('flex');
  } else {
    btn.innerHTML = `<i data-lucide="lock" class="w-3.5 h-3.5"></i><span>เหรัญญิก</span>`;
    btn.className = 'flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-sky-50 text-sky-700 hover:bg-sky-100 transition';
    badge.textContent = state.settings.school_name;
    badge.className = 'text-[11px] text-slate-400 leading-tight';
    addExpBtn.classList.add('hidden');
    addExpBtn.classList.remove('flex');
  }
  lucide.createIcons();
}

function renderNav() {
  const items = state.isTreasurer
    ? [
        { id: 'dashboard', label: 'ภาพรวม', icon: 'layout-dashboard' },
        { id: 'collect', label: 'เก็บเงิน', icon: 'wallet' },
        { id: 'report', label: 'รายงาน', icon: 'file-spreadsheet' },
        { id: 'expenses', label: 'รายจ่าย', icon: 'receipt' },
        { id: 'topics', label: 'หัวข้อ', icon: 'tags' },
        { id: 'students', label: 'นักเรียน', icon: 'users' }
      ]
    : [
        { id: 'dashboard', label: 'ภาพรวม', icon: 'layout-dashboard' },
        { id: 'report', label: 'รายงานบัญชี', icon: 'file-spreadsheet' },
        { id: 'expenses', label: 'รายจ่าย', icon: 'receipt' }
      ];

  const container = document.getElementById('bottomNavContainer');
  container.innerHTML = items.map(item => `
    <button onclick="switchTab('${item.id}')" id="nav-${item.id}" class="flex flex-col items-center justify-center flex-1 py-0.5 text-slate-400 transition ${state.activeTab === item.id ? 'nav-active' : ''}">
      <div class="nav-icon-wrap px-2 py-0.5 rounded-full transition">
        <i data-lucide="${item.icon}" class="w-4 h-4"></i>
      </div>
      <span class="text-[10px] font-medium mt-0.5 leading-none">${item.label}</span>
    </button>
  `).join('');
  lucide.createIcons();
}

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
  document.getElementById(`tab-${tabId}`).classList.remove('hidden');

  document.querySelectorAll('#bottomNavContainer button').forEach(btn => btn.classList.remove('nav-active'));
  const activeBtn = document.getElementById(`nav-${tabId}`);
  if (activeBtn) activeBtn.classList.add('nav-active');

  if (tabId !== 'collect') {
    document.getElementById('batchSaveBar').classList.add('hidden');
  } else {
    updateBatchBar();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ==========================================
// TAB 1: DASHBOARD & แจ้งเตือนค้างชำระ
// ==========================================
function setDashPeriod(period) {
  state.dashPeriod = period;
  document.querySelectorAll('.period-btn').forEach(btn => {
    btn.className = 'period-btn flex-1 py-1 text-xs font-medium rounded-md transition text-slate-500';
  });
  document.getElementById(`period-${period}`).className = 'period-btn flex-1 py-1 text-xs font-medium rounded-md transition bg-white text-sky-600 shadow-sm';
  renderDashboard();
}

function renderDashboard() {
  const paidTxs = state.transactions.filter(t => t.status === 'paid');
  const initialBal = Number(state.settings.initial_balance) || 0;
  const totalInc = paidTxs.reduce((sum, t) => sum + t.amount, 0);
  const totalExp = state.expenses.reduce((sum, e) => sum + e.amount, 0);
  const netBalance = initialBal + totalInc - totalExp;

  document.getElementById('dashNetBalance').textContent = formatBaht(netBalance);
  document.getElementById('dashTotalIncome').textContent = formatBaht(totalInc);
  document.getElementById('dashTotalExpense').textContent = formatBaht(totalExp);

  // ยอดตามช่วงเวลา
  const pInc = paidTxs.filter(t => isDateInPeriod(t.date, state.dashPeriod)).reduce((s, t) => s + t.amount, 0);
  const pExp = state.expenses.filter(e => isDateInPeriod(e.date, state.dashPeriod)).reduce((s, e) => s + e.amount, 0);
  document.getElementById('dashPeriodIncome').textContent = formatBaht(pInc);
  document.getElementById('dashPeriodExpense').textContent = formatBaht(pExp);

  // สรุปยอดที่เก็บได้สัปดาห์นี้แยกตามหัวข้อ
  const weekPaidTxs = paidTxs.filter(t => isDateInPeriod(t.date, 'week'));
  const activeTopics = state.topics.filter(t => t.is_active);
  const weeklySumContainer = document.getElementById('weeklyTopicSummary');
  if (activeTopics.length === 0) {
    weeklySumContainer.innerHTML = `<p class="col-span-3 text-[11px] text-slate-400">ยังไม่มีหัวข้อ</p>`;
  } else {
    weeklySumContainer.innerHTML = activeTopics.map(t => {
      const sum = weekPaidTxs.filter(tx => tx.topic_id === t.topic_id).reduce((acc, tx) => acc + tx.amount, 0);
      return `
        <div class="bg-sky-50/60 border border-sky-100 rounded-lg px-2 py-1.5 text-center">
          <p class="text-[10px] text-slate-500 truncate">${escapeHtml(t.title)}</p>
          <p class="text-xs font-bold text-sky-700">${formatBaht(sum)}</p>
        </div>
      `;
    }).join('');
  }

  // แจ้งเตือนค้างชำระ (รองรับทั้ง recurring/onetime และ individual)
  const container = document.getElementById('unpaidListContainer');
  if (activeTopics.length === 0) {
    container.innerHTML = `<div class="soft-card p-4 text-center text-xs text-slate-400">ยังไม่มีหัวข้อการเก็บเงินที่เปิดใช้งาน</div>`;
    document.getElementById('unpaidSummaryCount').textContent = '';
    return;
  }

  const cardsHtml = activeTopics.map(topic => {
    if (topic.type === 'individual') {
      // เช็กเฉพาะรายการที่ลงค้างชำระไว้ (status === 'unpaid')
      const unpaidTxs = state.transactions.filter(tx => tx.topic_id === topic.topic_id && tx.status === 'unpaid');
      if (unpaidTxs.length === 0) {
        return `
          <div class="soft-card p-3 flex items-center justify-between border-l-4 border-l-emerald-400">
            <div>
              <p class="text-sm font-semibold text-slate-700">${escapeHtml(topic.title)}</p>
              <p class="text-xs text-emerald-600">ไม่มีรายการค้างชำระ (รายบุคคล)</p>
            </div>
            <span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium">เคลียร์แล้ว</span>
          </div>
        `;
      }
      const totalUnpaidAmt = unpaidTxs.reduce((s, t) => s + t.amount, 0);
      const namesHtml = unpaidTxs.map(tx => {
        const stu = state.students.find(s => s.student_id === tx.student_id);
        const label = stu ? `เลขที่ ${stu.number} ${escapeHtml(stu.name)}` : 'ไม่ระบุชื่อ';
        return `<span class="inline-block bg-amber-50 text-amber-800 text-[11px] px-2 py-0.5 rounded-md border border-amber-200">${label} (${formatBaht(tx.amount)})</span>`;
      }).join('');

      return `
        <div class="soft-card p-3 border-l-4 border-l-amber-400">
          <div class="flex items-center justify-between gap-2">
            <div class="cursor-pointer flex-1" onclick="toggleUnpaidDetail('${topic.topic_id}')">
              <div class="flex items-center gap-1.5">
                <p class="text-sm font-semibold text-slate-700">${escapeHtml(topic.title)}</p>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">รายบุคคล</span>
              </div>
              <p class="text-xs text-amber-700">ค้างชำระ <strong>${unpaidTxs.length} รายการ</strong> (รวม ${formatBaht(totalUnpaidAmt)}) • แตะดูชื่อ</p>
            </div>
            ${state.isTreasurer ? `
              <button onclick="copyUnpaidList('${topic.topic_id}')" class="shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 text-slate-600 hover:text-sky-700 text-xs font-medium transition">
                <i data-lucide="copy" class="w-3.5 h-3.5"></i> คัดลอก
              </button>
            ` : ''}
          </div>
          <div id="unpaid-detail-${topic.topic_id}" class="hidden mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-1">
            ${namesHtml}
          </div>
        </div>
      `;
    }

    // สำหรับ recurring / onetime
    const unpaidStudents = getUnpaidStudentsForTopic(topic, getTodayStr());
    const periodLabel = topic.type === 'recurring'
      ? (topic.frequency === 'daily' ? 'รอบวันนี้' : 'รอบสัปดาห์นี้')
      : 'รายการเฉพาะกิจ';

    if (unpaidStudents.length === 0) {
      return `
        <div class="soft-card p-3 flex items-center justify-between border-l-4 border-l-emerald-400">
          <div>
            <p class="text-sm font-semibold text-slate-700">${escapeHtml(topic.title)}</p>
            <p class="text-xs text-emerald-600">จ่ายครบทุกคนแล้ว (${periodLabel})</p>
          </div>
          <span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium">ครบแล้ว</span>
        </div>
      `;
    }

    const namesHtml = unpaidStudents.map(s => `
      <span class="inline-block bg-rose-50 text-rose-700 text-[11px] px-2 py-0.5 rounded-md border border-rose-100">
        เลขที่ ${s.number} ${escapeHtml(s.name)}
      </span>
    `).join('');

    return `
      <div class="soft-card p-3 border-l-4 border-l-rose-400">
        <div class="flex items-center justify-between gap-2">
          <div class="cursor-pointer flex-1" onclick="toggleUnpaidDetail('${topic.topic_id}')">
            <div class="flex items-center gap-1.5">
              <p class="text-sm font-semibold text-slate-700">${escapeHtml(topic.title)}</p>
              <span class="text-[11px] text-slate-400">(${formatBaht(topic.amount)})</span>
            </div>
            <p class="text-xs text-rose-600">${periodLabel} • ค้าง <strong>${unpaidStudents.length} คน</strong> (แตะดูชื่อ)</p>
          </div>
          ${state.isTreasurer ? `
            <button onclick="copyUnpaidList('${topic.topic_id}')" class="shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 text-slate-600 hover:text-sky-700 text-xs font-medium transition">
              <i data-lucide="copy" class="w-3.5 h-3.5"></i> คัดลอก
            </button>
          ` : ''}
        </div>
        <div id="unpaid-detail-${topic.topic_id}" class="hidden mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-1">
          ${namesHtml}
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = cardsHtml;
  document.getElementById('unpaidSummaryCount').textContent = `รวม ${activeTopics.length} หัวข้อ`;
}

function toggleUnpaidDetail(topicId) {
  const el = document.getElementById(`unpaid-detail-${topicId}`);
  if (el) el.classList.toggle('hidden');
}

function copyUnpaidList(topicId) {
  const topic = state.topics.find(t => t.topic_id === topicId);
  if (!topic) return;
  let fullText = '';

  if (topic.type === 'individual') {
    const unpaidTxs = state.transactions.filter(tx => tx.topic_id === topic.topic_id && tx.status === 'unpaid');
    const lines = unpaidTxs.map(tx => {
      const stu = state.students.find(s => s.student_id === tx.student_id);
      return `- เลขที่ ${stu ? stu.number : '?'} ${stu ? stu.name : 'ไม่ระบุ'} (${tx.amount} บาท)`;
    }).join('\n');
    fullText = `แจ้งเตือนค้างชำระ: ${topic.title}\nจำนวน ${unpaidTxs.length} รายการ:\n${lines}`;
  } else {
    const unpaid = getUnpaidStudentsForTopic(topic, getTodayStr());
    const listText = unpaid.map(s => `- เลขที่ ${s.number} ${s.name}`).join('\n');
    fullText = `แจ้งเตือนค้างชำระ: ${topic.title} (${topic.amount} บาท)\nยังไม่ชำระ ${unpaid.length} คน:\n${listText}`;
  }

  navigator.clipboard.writeText(fullText).then(() => {
    Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'คัดลอกรายชื่อแล้ว พร้อมวางลงแชท', showConfirmButton: false, timer: 1800 });
  });
}

// ==========================================
// TAB 2: COLLECT (เก็บเงิน & ค่าปรับรายบุคคล)
// ==========================================
function populateTopicDropdown() {
  const select = document.getElementById('collectTopicSelect');
  const activeTopics = state.topics.filter(t => t.is_active);
  if (activeTopics.length === 0) {
    select.innerHTML = `<option value="">-- กรุณาเพิ่มหัวข้อก่อน --</option>`;
    return;
  }
  const currentVal = select.value;
  select.innerHTML = activeTopics.map(t => {
    const tag = t.type === 'individual' ? '[รายบุคคล] ' : '';
    return `<option value="${t.topic_id}">${tag}${escapeHtml(t.title)} (${t.amount} บ.)</option>`;
  }).join('');
  if (currentVal && activeTopics.some(t => t.topic_id === currentVal)) {
    select.value = currentVal;
  }
}

function setIndividualRecordStatus(status) {
  state.individualRecordStatus = status;
  const btnPaid = document.getElementById('ind-status-paid');
  const btnUnpaid = document.getElementById('ind-status-unpaid');
  if (status === 'paid') {
    btnPaid.className = 'px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500 text-white transition';
    btnUnpaid.className = 'px-2 py-0.5 rounded text-[11px] font-medium text-slate-500 transition';
  } else {
    btnPaid.className = 'px-2 py-0.5 rounded text-[11px] font-medium text-slate-500 transition';
    btnUnpaid.className = 'px-2 py-0.5 rounded text-[11px] font-medium bg-amber-500 text-white transition';
  }
  updateBatchBar();
}

function setCollectFilter(filter) {
  state.collectFilter = filter;
  ['unpaid', 'paid', 'all'].forEach(f => {
    const btn = document.getElementById(`cfilter-${f}`);
    if (f === filter) {
      btn.className = 'cfilter-btn flex-1 py-1 rounded-lg text-xs font-medium bg-sky-100 text-sky-800 border border-sky-200';
    } else {
      btn.className = 'cfilter-btn flex-1 py-1 rounded-lg text-xs font-medium bg-slate-50 text-slate-500 border border-slate-200';
    }
  });
  renderCollectList();
}

function renderCollectList() {
  const topicId = document.getElementById('collectTopicSelect').value;
  const dateStr = document.getElementById('collectDateInput').value || getTodayStr();
  const topic = state.topics.find(t => t.topic_id === topicId);
  const container = document.getElementById('collectStudentList');
  const indBar = document.getElementById('individualModeBar');

  state.selectedForBatch = {};
  updateBatchBar();

  if (!topic) {
    indBar.classList.add('hidden');
    container.innerHTML = `<div class="soft-card p-5 text-center text-xs text-slate-400">กรุณาสร้างหัวข้อการเก็บเงินที่แท็บ "หัวข้อ" ก่อน</div>`;
    return;
  }

  // โหมดรายบุคคล (ค่าเวร / ค่าคำหยาบคาย)
  if (topic.type === 'individual') {
    indBar.classList.remove('hidden');
    let html = '';

    // แสดงรายการที่ค้างชำระอยู่ของหัวข้อนี้ให้กด "รับเงินแล้ว" ได้เลย
    const unpaidTxs = state.transactions.filter(tx => tx.topic_id === topic.topic_id && tx.status === 'unpaid');
    if (state.collectFilter !== 'paid' && unpaidTxs.length > 0) {
      html += `<p class="text-[11px] font-semibold text-amber-700 px-1 pt-1">รายการค้างชำระ (กดปุ่มรับเงินเมื่อจ่ายแล้ว)</p>`;
      html += unpaidTxs.map(tx => {
        const stu = state.students.find(s => s.student_id === tx.student_id);
        return `
          <div class="soft-card px-3 py-2 flex items-center justify-between bg-amber-50/50 border-amber-200">
            <div class="flex items-center gap-2.5">
              <span class="w-7 h-7 rounded-full bg-amber-100 text-amber-800 font-semibold text-xs flex items-center justify-center">${stu ? stu.number : '?'}</span>
              <div>
                <p class="text-sm font-medium text-slate-700 leading-tight">${escapeHtml(stu ? stu.name : 'ไม่ระบุชื่อ')}</p>
                <p class="text-[11px] text-amber-700">ค้าง ${formatBaht(tx.amount)} (${tx.date})</p>
              </div>
            </div>
            <div class="flex items-center gap-1.5">
              <button onclick="markAsPaid('${tx.tx_id}')" class="px-2.5 py-1 rounded-lg bg-emerald-500 text-white text-[11px] font-medium hover:bg-emerald-600 transition">รับเงินแล้ว</button>
              <button onclick="deleteTx('${tx.tx_id}')" class="p-1.5 rounded-lg text-rose-400 hover:bg-rose-50"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
            </div>
          </div>
        `;
      }).join('');
    }

    // แสดงรายการที่จ่ายแล้วในวันที่เลือก
    const paidTodayTxs = state.transactions.filter(tx => tx.topic_id === topic.topic_id && tx.status === 'paid' && tx.date === dateStr);
    if (state.collectFilter === 'paid') {
      if (paidTodayTxs.length === 0) {
        container.innerHTML = `<div class="soft-card p-5 text-center text-xs text-slate-400">ยังไม่มีรายการจ่ายในวันที่ ${dateStr}</div>`;
        return;
      }
      container.innerHTML = paidTodayTxs.map(tx => {
        const stu = state.students.find(s => s.student_id === tx.student_id);
        return `
          <div class="soft-card px-3 py-2 flex items-center justify-between bg-emerald-50/40 border-emerald-100">
            <div class="flex items-center gap-2.5">
              <span class="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 font-semibold text-xs flex items-center justify-center">${stu ? stu.number : '?'}</span>
              <div>
                <p class="text-sm font-medium text-slate-700 leading-tight">${escapeHtml(stu ? stu.name : 'ไม่ระบุชื่อ')}</p>
                <p class="text-[11px] text-emerald-600">จ่ายแล้ว ${formatBaht(tx.amount)} (${tx.date})</p>
              </div>
            </div>
            <button onclick="deleteTx('${tx.tx_id}')" class="p-1.5 rounded-lg text-rose-400 hover:bg-rose-50"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
          </div>
        `;
      }).join('');
      lucide.createIcons();
      return;
    }

    // แสดงรายชื่อนักเรียนทั้งหมดเพื่อให้แตะเลือกบันทึกค่าปรับใหม่ได้
    html += `<p class="text-[11px] font-semibold text-slate-500 px-1 pt-2">แตะเลือกนักเรียนเพื่อบันทึกเพิ่ม</p>`;
    html += state.students.map(s => `
      <div id="row-stu-${s.student_id}" onclick="toggleSelectStudent('${s.student_id}', ${topic.amount})" class="soft-card px-3 py-2 flex items-center justify-between cursor-pointer hover:border-sky-300 transition select-none">
        <div class="flex items-center gap-2.5">
          <span id="badge-stu-${s.student_id}" class="w-7 h-7 rounded-full bg-slate-100 text-slate-600 font-semibold text-xs flex items-center justify-center transition">${s.number}</span>
          <div>
            <p class="text-sm font-medium text-slate-700 leading-tight">${escapeHtml(s.name)}</p>
            <p id="amt-label-${s.student_id}" class="text-[11px] text-slate-400">ยอด ${formatBaht(topic.amount)}</p>
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          <button onclick="event.stopPropagation(); editCustomAmount('${s.student_id}', ${topic.amount})" class="p-1.5 rounded-lg bg-slate-50 text-slate-400 hover:text-sky-600 transition" title="แก้ยอดเงิน">
            <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
          </button>
          <div id="check-stu-${s.student_id}" class="w-5 h-5 rounded-full border-2 border-slate-300 flex items-center justify-center transition"></div>
        </div>
      </div>
    `).join('');

    container.innerHTML = html;
    lucide.createIcons();
    return;
  }

  // โหมดปกติ (recurring / onetime)
  indBar.classList.add('hidden');
  const paidMap = getPaidMapForTopic(topic, dateStr);
  const filtered = state.students.filter(s => {
    const isPaid = Boolean(paidMap[s.student_id]);
    if (state.collectFilter === 'unpaid') return !isPaid;
    if (state.collectFilter === 'paid') return isPaid;
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="soft-card p-5 text-center text-xs text-slate-400">ไม่มีรายชื่อในหมวดหมู่นี้</div>`;
    return;
  }

  container.innerHTML = filtered.map(s => {
    const tx = paidMap[s.student_id];
    if (tx) {
      return `
        <div class="soft-card px-3 py-2 flex items-center justify-between bg-emerald-50/40 border-emerald-100">
          <div class="flex items-center gap-2.5">
            <span class="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 font-semibold text-xs flex items-center justify-center">${s.number}</span>
            <div>
              <p class="text-sm font-medium text-slate-700 leading-tight">${escapeHtml(s.name)}</p>
              <p class="text-[11px] text-emerald-600">จ่ายแล้ว ${formatBaht(tx.amount)} (${tx.date})</p>
            </div>
          </div>
          <button onclick="deleteTx('${tx.tx_id}')" title="ยกเลิกการจ่าย" class="p-1.5 rounded-lg text-rose-400 hover:bg-rose-50 hover:text-rose-600 transition">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>
      `;
    }

    return `
      <div id="row-stu-${s.student_id}" onclick="toggleSelectStudent('${s.student_id}', ${topic.amount})" class="soft-card px-3 py-2 flex items-center justify-between cursor-pointer hover:border-sky-300 transition select-none">
        <div class="flex items-center gap-2.5">
          <span id="badge-stu-${s.student_id}" class="w-7 h-7 rounded-full bg-slate-100 text-slate-600 font-semibold text-xs flex items-center justify-center transition">${s.number}</span>
          <div>
            <p class="text-sm font-medium text-slate-700 leading-tight">${escapeHtml(s.name)}</p>
            <p id="amt-label-${s.student_id}" class="text-[11px] text-slate-400">ยอด ${formatBaht(topic.amount)}</p>
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          <button onclick="event.stopPropagation(); editCustomAmount('${s.student_id}', ${topic.amount})" class="p-1.5 rounded-lg bg-slate-50 text-slate-400 hover:text-sky-600 transition" title="แก้ยอดเงิน">
            <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
          </button>
          <div id="check-stu-${s.student_id}" class="w-5 h-5 rounded-full border-2 border-slate-300 flex items-center justify-center transition"></div>
        </div>
      </div>
    `;
  }).join('');
  lucide.createIcons();
}

function toggleSelectStudent(studentId, defaultAmount) {
  if (state.selectedForBatch[studentId] !== undefined) {
    delete state.selectedForBatch[studentId];
  } else {
    state.selectedForBatch[studentId] = defaultAmount;
  }
  updateStudentRowUI(studentId, defaultAmount);
  updateBatchBar();
}

async function editCustomAmount(studentId, defaultAmount) {
  const current = state.selectedForBatch[studentId] ?? defaultAmount;
  const { value: amt } = await Swal.fire({
    title: 'ระบุจำนวนเงิน (บาท)',
    input: 'number',
    inputValue: current,
    showCancelButton: true,
    confirmButtonText: 'ตกลง',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#60A5FA'
  });
  if (amt !== undefined && amt !== '' && Number(amt) > 0) {
    state.selectedForBatch[studentId] = Number(amt);
    updateStudentRowUI(studentId, defaultAmount);
    updateBatchBar();
  }
}

function updateStudentRowUI(studentId, defaultAmount) {
  const isSelected = state.selectedForBatch[studentId] !== undefined;
  const row = document.getElementById(`row-stu-${studentId}`);
  const badge = document.getElementById(`badge-stu-${studentId}`);
  const check = document.getElementById(`check-stu-${studentId}`);
  const label = document.getElementById(`amt-label-${studentId}`);
  if (!row) return;

  if (isSelected) {
    row.classList.add('border-sky-400', 'bg-sky-50/50');
    badge.className = 'w-7 h-7 rounded-full bg-sky-500 text-white font-semibold text-xs flex items-center justify-center transition';
    check.className = 'w-5 h-5 rounded-full bg-sky-500 border-2 border-sky-500 text-white flex items-center justify-center transition';
    check.innerHTML = `<i data-lucide="check" class="w-3 h-3"></i>`;
    label.textContent = `เลือก ${formatBaht(state.selectedForBatch[studentId])}`;
    label.className = 'text-[11px] text-sky-600 font-medium';
    lucide.createIcons();
  } else {
    row.classList.remove('border-sky-400', 'bg-sky-50/50');
    badge.className = 'w-7 h-7 rounded-full bg-slate-100 text-slate-600 font-semibold text-xs flex items-center justify-center transition';
    check.className = 'w-5 h-5 rounded-full border-2 border-slate-300 flex items-center justify-center transition';
    check.innerHTML = '';
    label.textContent = `ยอด ${formatBaht(defaultAmount)}`;
    label.className = 'text-[11px] text-slate-400';
  }
}

function updateBatchBar() {
  const entries = Object.entries(state.selectedForBatch);
  const bar = document.getElementById('batchSaveBar');
  if (entries.length === 0 || state.activeTab !== 'collect') {
    bar.classList.add('hidden');
    return;
  }
  const total = entries.reduce((sum, [, amt]) => sum + amt, 0);
  const topicId = document.getElementById('collectTopicSelect').value;
  const topic = state.topics.find(t => t.topic_id === topicId);
  const actionLabel = (topic && topic.type === 'individual' && state.individualRecordStatus === 'unpaid')
    ? 'ลงค้างชำระ'
    : 'รับเงิน';
  document.getElementById('batchSaveText').textContent = `${actionLabel} ${entries.length} คน • รวม ${formatBaht(total)}`;
  bar.classList.remove('hidden');
}

async function submitBatchTransactions() {
  const topicId = document.getElementById('collectTopicSelect').value;
  const topic = state.topics.find(t => t.topic_id === topicId);
  const dateStr = document.getElementById('collectDateInput').value || getTodayStr();
  const status = (topic && topic.type === 'individual') ? state.individualRecordStatus : 'paid';

  const items = Object.entries(state.selectedForBatch).map(([student_id, amount]) => ({
    date: dateStr,
    topic_id: topicId,
    student_id,
    amount,
    status,
    note: ''
  }));

  if (items.length === 0) return;
  const ok = await postAPI({ action: 'recordTransactions', items });
  if (ok) {
    Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: `บันทึกเรียบร้อย ${items.length} รายการ`, showConfirmButton: false, timer: 1800 });
  }
}

async function markAsPaid(txId) {
  const ok = await postAPI({ action: 'markTransactionPaid', tx_id: txId, date: getTodayStr() });
  if (ok) {
    Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'บันทึกรับชำระเรียบร้อย', showConfirmButton: false, timer: 1500 });
  }
}

async function deleteTx(txId) {
  const res = await Swal.fire({
    title: 'ลบรายการนี้?',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'ลบรายการ',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#F43F5E'
  });
  if (res.isConfirmed) {
    await postAPI({ action: 'deleteTransaction', tx_id: txId });
  }
}

// ==========================================
// TAB 3: ACCOUNTING REPORT (รายงานบัญชี)
// ==========================================
function setReportRange(range) {
  state.reportRange = range;
  ['week', 'month', 'all', 'custom'].forEach(r => {
    const btn = document.getElementById(`rep-btn-${r}`);
    if (r === range) {
      btn.className = 'rep-btn py-1 rounded-lg text-xs font-medium bg-sky-100 text-sky-800 border border-sky-200';
    } else {
      btn.className = 'rep-btn py-1 rounded-lg text-xs font-medium bg-slate-50 text-slate-500 border border-slate-200';
    }
  });
  const customWrap = document.getElementById('reportCustomDates');
  if (range === 'custom') {
    customWrap.classList.remove('hidden');
    customWrap.classList.add('grid');
  } else {
    customWrap.classList.add('hidden');
    customWrap.classList.remove('grid');
  }
  renderReport();
}

function renderReport() {
  const today = getTodayStr();
  let startDate = '';
  let endDate = '';
  let periodTitle = '';

  if (state.reportRange === 'week') {
    const w = getWeekRange(today);
    startDate = w.start;
    endDate = w.end;
    periodTitle = `ประจำสัปดาห์ (${formatThaiDate(startDate)} - ${formatThaiDate(endDate)})`;
  } else if (state.reportRange === 'month') {
    startDate = today.slice(0, 7) + '-01';
    endDate = today.slice(0, 7) + '-31';
    periodTitle = `ประจำเดือน (${today.slice(0, 7)})`;
  } else if (state.reportRange === 'custom') {
    startDate = document.getElementById('repStartDate').value || '2000-01-01';
    endDate = document.getElementById('repEndDate').value || '2099-12-31';
    periodTitle = `ช่วงวันที่ ${formatThaiDate(startDate)} ถึง ${formatThaiDate(endDate)}`;
  } else {
    startDate = '0000-01-01';
    endDate = '9999-12-31';
    periodTitle = 'สรุปยอดสะสมทั้งหมด';
  }

  document.getElementById('repHeaderSchool').textContent = `${state.settings.class_name} ${state.settings.school_name}`;
  document.getElementById('repHeaderPeriod').textContent = periodTitle;

  const paidTxs = state.transactions.filter(t => t.status === 'paid');
  const initialBal = Number(state.settings.initial_balance) || 0;

  // คำนวณยอดยกมา (ก่อน startDate)
  const prevInc = paidTxs.filter(t => t.date < startDate).reduce((s, t) => s + t.amount, 0);
  const prevExp = state.expenses.filter(e => e.date < startDate).reduce((s, e) => s + e.amount, 0);
  const broughtForward = initialBal + prevInc - prevExp;

  // กรองรายการในช่วงเวลา
  const periodTxs = paidTxs.filter(t => t.date >= startDate && t.date <= endDate);
  const periodExps = state.expenses.filter(e => e.date >= startDate && e.date <= endDate);

  const periodTotalInc = periodTxs.reduce((s, t) => s + t.amount, 0);
  const periodTotalExp = periodExps.reduce((s, e) => s + e.amount, 0);
  const closingBalance = broughtForward + periodTotalInc - periodTotalExp;

  document.getElementById('repBroughtForward').textContent = formatBahtDec(broughtForward);
  document.getElementById('repTotalIncome').textContent = formatBahtDec(periodTotalInc);
  document.getElementById('repTotalExpense').textContent = formatBahtDec(periodTotalExp);
  document.getElementById('repClosingBalance').textContent = formatBahtDec(closingBalance);

  // สรุปรายรับแยกตามหัวข้อ
  const catMap = {};
  periodTxs.forEach(tx => {
    const topic = state.topics.find(tp => tp.topic_id === tx.topic_id);
    const title = topic ? topic.title : 'รายรับอื่นๆ';
    catMap[title] = (catMap[title] || 0) + tx.amount;
  });
  const catContainer = document.getElementById('repCategoryBreakdown');
  const catEntries = Object.entries(catMap);
  if (catEntries.length === 0) {
    catContainer.innerHTML = `<p class="col-span-3 text-slate-400 text-[11px]">ไม่มีรายรับในช่วงเวลานี้</p>`;
  } else {
    catContainer.innerHTML = catEntries.map(([title, amt]) => `
      <div class="flex justify-between items-center bg-white px-2 py-1 rounded-lg border border-slate-100">
        <span class="text-slate-600 truncate pr-1">${escapeHtml(title)}</span>
        <span class="font-semibold text-emerald-700 whitespace-nowrap">${formatBaht(amt)}</span>
      </div>
    `).join('');
  }

  // สร้างแถวสมุดบัญชี (Cash Book) รวบยอดรายรับต่อวัน+หัวข้อ เพื่อความกระชับเหมือนนักบัญชี
  const ledger = [];
  const groupedInc = {};
  periodTxs.forEach(tx => {
    const key = `${tx.date}__${tx.topic_id}`;
    if (!groupedInc[key]) {
      const topic = state.topics.find(tp => tp.topic_id === tx.topic_id);
      groupedInc[key] = {
        date: tx.date,
        title: topic ? topic.title : 'รายรับทั่วไป',
        count: 0,
        income: 0,
        expense: 0
      };
    }
    groupedInc[key].count += 1;
    groupedInc[key].income += tx.amount;
  });

  Object.values(groupedInc).forEach(g => {
    ledger.push({
      date: g.date,
      label: `รับ${g.title} (${g.count} รายการ)`,
      income: g.income,
      expense: 0
    });
  });

  periodExps.forEach(exp => {
    ledger.push({
      date: exp.date,
      label: `${exp.title}${exp.note ? ' (' + exp.note + ')' : ''}`,
      income: 0,
      expense: exp.amount
    });
  });

  ledger.sort((a, b) => a.date.localeCompare(b.date));

  let runningBal = broughtForward;
  let rowsHtml = `
    <tr class="bg-slate-50/70 font-medium text-slate-600">
      <td class="py-2 px-2 whitespace-nowrap">-</td>
      <td class="py-2 px-2">ยอดยกมา</td>
      <td class="py-2 px-2 text-right">-</td>
      <td class="py-2 px-2 text-right">-</td>
      <td class="py-2 px-2 text-right font-semibold">${formatNumberDec(runningBal)}</td>
    </tr>
  `;

  if (ledger.length === 0) {
    rowsHtml += `
      <tr>
        <td colspan="5" class="py-4 text-center text-slate-400">ไม่มีรายการเคลื่อนไหวในช่วงเวลานี้</td>
      </tr>
    `;
  } else {
    rowsHtml += ledger.map(row => {
      runningBal += row.income - row.expense;
      return `
        <tr>
          <td class="py-2 px-2 whitespace-nowrap text-slate-500">${formatShortDate(row.date)}</td>
          <td class="py-2 px-2 text-slate-700">${escapeHtml(row.label)}</td>
          <td class="py-2 px-2 text-right font-medium text-emerald-700">${row.income > 0 ? formatNumberDec(row.income) : '-'}</td>
          <td class="py-2 px-2 text-right font-medium text-rose-600">${row.expense > 0 ? formatNumberDec(row.expense) : '-'}</td>
          <td class="py-2 px-2 text-right font-semibold text-slate-800">${formatNumberDec(runningBal)}</td>
        </tr>
      `;
    }).join('');
  }

  rowsHtml += `
    <tr class="bg-sky-50/70 font-bold text-slate-800 border-t-2 border-sky-200">
      <td colspan="2" class="py-2 px-2 text-right">รวมยอดช่วงนี้ / คงเหลือสุทธิ</td>
      <td class="py-2 px-2 text-right text-emerald-700">${formatNumberDec(periodTotalInc)}</td>
      <td class="py-2 px-2 text-right text-rose-600">${formatNumberDec(periodTotalExp)}</td>
      <td class="py-2 px-2 text-right text-sky-800">${formatNumberDec(closingBalance)}</td>
    </tr>
  `;

  document.getElementById('repCashBookBody').innerHTML = rowsHtml;
}

// ==========================================
// TAB 4: EXPENSES (ค่าใช้จ่าย)
// ==========================================
function renderExpenses() {
  const container = document.getElementById('expenseListContainer');
  const sorted = [...state.expenses].sort((a, b) => b.date.localeCompare(a.date));

  if (sorted.length === 0) {
    container.innerHTML = `<div class="soft-card p-5 text-center text-xs text-slate-400">ยังไม่มีรายการค่าใช้จ่าย</div>`;
    return;
  }

  container.innerHTML = sorted.map(exp => `
    <div class="soft-card px-3 py-2.5 flex items-center justify-between">
      <div>
        <p class="text-sm font-semibold text-slate-700 leading-tight">${escapeHtml(exp.title)}</p>
        <p class="text-[11px] text-slate-400 mt-0.5">${exp.date}${exp.note ? ' • ' + escapeHtml(exp.note) : ''}</p>
      </div>
      <div class="flex items-center gap-2">
        <span class="text-sm font-bold text-rose-600">-${formatBaht(exp.amount)}</span>
        ${state.isTreasurer ? `
          <button onclick="deleteExpense('${exp.exp_id}')" class="p-1.5 rounded-lg text-slate-300 hover:text-rose-500 transition">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        ` : ''}
      </div>
    </div>
  `).join('');
  lucide.createIcons();
}

async function openAddExpenseModal() {
  const { value: formValues } = await Swal.fire({
    title: 'บันทึกรายจ่ายห้อง',
    html: `
      <div class="space-y-3 text-left">
        <input id="exp-date" type="date" value="${getTodayStr()}" class="w-full rounded-xl border p-2.5 text-sm">
        <input id="exp-title" type="text" placeholder="รายการ (เช่น ซื้อปากกาไวท์บอร์ด)" class="w-full rounded-xl border p-2.5 text-sm">
        <input id="exp-amount" type="number" placeholder="จำนวนเงิน (บาท)" class="w-full rounded-xl border p-2.5 text-sm">
        <input id="exp-note" type="text" placeholder="หมายเหตุ (ถ้ามี)" class="w-full rounded-xl border p-2.5 text-sm">
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#60A5FA',
    preConfirm: () => {
      const title = document.getElementById('exp-title').value.trim();
      const amount = Number(document.getElementById('exp-amount').value);
      if (!title || !amount || amount <= 0) {
        Swal.showValidationMessage('กรุณากรอกรายการและจำนวนเงินให้ครบถ้วน');
        return false;
      }
      return {
        date: document.getElementById('exp-date').value,
        title,
        amount,
        note: document.getElementById('exp-note').value.trim()
      };
    }
  });

  if (formValues) {
    await postAPI({ action: 'addExpense', ...formValues });
  }
}

async function deleteExpense(expId) {
  const res = await Swal.fire({
    title: 'ลบรายการค่าใช้จ่ายนี้?',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'ลบ',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#F43F5E'
  });
  if (res.isConfirmed) {
    await postAPI({ action: 'deleteExpense', exp_id: expId });
  }
}

// ==========================================
// TAB 5: TOPICS (หัวข้อเก็บเงิน 3 รูปแบบ)
// ==========================================
function renderTopics() {
  const container = document.getElementById('topicListContainer');
  if (state.topics.length === 0) {
    container.innerHTML = `<div class="soft-card p-5 text-center text-xs text-slate-400">ยังไม่มีหัวข้อการเก็บเงิน</div>`;
    return;
  }

  container.innerHTML = state.topics.map(t => {
    let typeLabel = 'รายการเฉพาะกิจ';
    let badgeClass = 'bg-amber-50 text-amber-700';
    if (t.type === 'recurring') {
      typeLabel = t.frequency === 'daily' ? 'เก็บประจำ (รายวัน)' : 'เก็บประจำ (รายสัปดาห์)';
      badgeClass = 'bg-sky-50 text-sky-700';
    } else if (t.type === 'individual') {
      typeLabel = 'เฉพาะรายบุคคล / ค่าปรับ';
      badgeClass = 'bg-purple-50 text-purple-700';
    }

    return `
      <div class="soft-card px-3 py-2.5 flex items-center justify-between ${t.is_active ? '' : 'opacity-60'}">
        <div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <p class="text-sm font-semibold text-slate-700">${escapeHtml(t.title)}</p>
            <span class="px-1.5 py-0.5 rounded-md text-[10px] font-medium ${badgeClass}">${typeLabel}</span>
          </div>
          <p class="text-[11px] text-slate-500 mt-0.5">ยอดมาตรฐาน: <strong>${formatBaht(t.amount)}</strong></p>
        </div>
        <div class="flex items-center gap-1.5">
          <button onclick="toggleTopicStatus('${t.topic_id}', ${!t.is_active})" class="px-2 py-1 rounded-lg text-[11px] font-medium transition ${t.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}">
            ${t.is_active ? 'เปิดอยู่' : 'ปิดแล้ว'}
          </button>
          <button onclick="openTopicModal('${t.topic_id}')" class="p-1.5 rounded-lg bg-slate-50 text-slate-400 hover:text-sky-600">
            <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
  lucide.createIcons();
}

async function openTopicModal(topicId = null) {
  const existing = topicId ? state.topics.find(t => t.topic_id === topicId) : null;
  const { value: formValues } = await Swal.fire({
    title: existing ? 'แก้ไขหัวข้อเก็บเงิน' : 'เพิ่มหัวข้อเก็บเงินใหม่',
    html: `
      <div class="space-y-3 text-left">
        <input id="top-title" type="text" value="${existing ? escapeHtml(existing.title) : ''}" placeholder="ชื่อหัวข้อ (เช่น ค่าห้อง, ค่าเวร, ค่าคำหยาบคาย)" class="w-full rounded-xl border p-2.5 text-sm">
        <input id="top-amount" type="number" value="${existing ? existing.amount : ''}" placeholder="จำนวนเงินมาตรฐาน (บาท)" class="w-full rounded-xl border p-2.5 text-sm">
        <select id="top-type" onchange="document.getElementById('top-freq-wrap').style.display = this.value === 'recurring' ? 'block' : 'none'" class="w-full rounded-xl border p-2.5 text-sm">
          <option value="recurring" ${existing?.type === 'recurring' ? 'selected' : ''}>เก็บทุกคนตามรอบ (เช่น ค่าห้อง)</option>
          <option value="individual" ${existing?.type === 'individual' ? 'selected' : ''}>เก็บเฉพาะรายบุคคล / ค่าปรับ (เช่น ค่าเวร, ค่าคำหยาบ)</option>
          <option value="onetime" ${existing?.type === 'onetime' ? 'selected' : ''}>เก็บทุกคนเฉพาะกิจ (เช่น ค่าชีท)</option>
        </select>
        <div id="top-freq-wrap" style="display: ${(!existing || existing.type === 'recurring') ? 'block' : 'none'}">
          <select id="top-freq" class="w-full rounded-xl border p-2.5 text-sm">
            <option value="weekly" ${existing?.frequency === 'weekly' ? 'selected' : ''}>เช็กยอดทุกสัปดาห์ (จันทร์-อาทิตย์)</option>
            <option value="daily" ${existing?.frequency === 'daily' ? 'selected' : ''}>เช็กยอดทุกวัน</option>
          </select>
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#60A5FA',
    preConfirm: () => {
      const title = document.getElementById('top-title').value.trim();
      const amount = Number(document.getElementById('top-amount').value);
      const type = document.getElementById('top-type').value;
      const frequency = type === 'recurring' ? document.getElementById('top-freq').value : 'none';
      if (!title || isNaN(amount)) {
        Swal.showValidationMessage('กรุณากรอกข้อมูลให้ครบถ้วน');
        return false;
      }
      return { title, amount, type, frequency };
    }
  });

  if (formValues) {
    if (existing) {
      await postAPI({ action: 'updateTopic', topic_id: existing.topic_id, is_active: existing.is_active, ...formValues });
    } else {
      await postAPI({ action: 'addTopic', ...formValues });
    }
  }
}

async function toggleTopicStatus(topicId, newStatus) {
  await postAPI({ action: 'toggleTopic', topic_id: topicId, is_active: newStatus });
}

// ==========================================
// TAB 6: STUDENTS (รายชื่อนักเรียน)
// ==========================================
function renderStudentList() {
  const keyword = (document.getElementById('studentSearchInput').value || '').toLowerCase();
  const container = document.getElementById('studentListContainer');
  const filtered = state.students.filter(s =>
    s.name.toLowerCase().includes(keyword) || String(s.number).includes(keyword)
  );

  if (filtered.length === 0) {
    container.innerHTML = `<div class="soft-card p-5 text-center text-xs text-slate-400">ไม่พบรายชื่อนักเรียน</div>`;
    return;
  }

  container.innerHTML = filtered.map(s => `
    <div class="soft-card px-3 py-2 flex items-center justify-between">
      <div class="flex items-center gap-2.5 cursor-pointer flex-1" onclick="showStudentHistory('${s.student_id}')">
        <span class="w-7 h-7 rounded-full bg-sky-50 text-sky-700 font-semibold text-xs flex items-center justify-center">${s.number}</span>
        <div>
          <p class="text-sm font-medium text-slate-700 leading-tight">${escapeHtml(s.name)}</p>
          <p class="text-[11px] text-slate-400">แตะเพื่อดูประวัติการจ่าย</p>
        </div>
      </div>
      <div class="flex items-center gap-1">
        <button onclick="openStudentModal('${s.student_id}')" class="p-1.5 rounded-lg text-slate-400 hover:text-sky-600">
          <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
        </button>
        <button onclick="deleteStudent('${s.student_id}')" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-500">
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    </div>
  `).join('');
  lucide.createIcons();
}

async function openStudentModal(studentId = null) {
  const existing = studentId ? state.students.find(s => s.student_id === studentId) : null;
  const { value: formValues } = await Swal.fire({
    title: existing ? 'แก้ไขข้อมูลนักเรียน' : 'เพิ่มนักเรียนใหม่',
    html: `
      <div class="space-y-3 text-left">
        <input id="stu-num" type="number" value="${existing ? existing.number : (state.students.length + 1)}" placeholder="เลขที่" class="w-full rounded-xl border p-2.5 text-sm">
        <input id="stu-name" type="text" value="${existing ? escapeHtml(existing.name) : ''}" placeholder="ชื่อ-นามสกุล" class="w-full rounded-xl border p-2.5 text-sm">
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#60A5FA',
    preConfirm: () => {
      const number = Number(document.getElementById('stu-num').value);
      const name = document.getElementById('stu-name').value.trim();
      if (!number || !name) {
        Swal.showValidationMessage('กรุณากรอกเลขที่และชื่อ-นามสกุล');
        return false;
      }
      return { number, name };
    }
  });

  if (formValues) {
    if (existing) {
      await postAPI({ action: 'updateStudent', student_id: existing.student_id, ...formValues });
    } else {
      await postAPI({ action: 'addStudent', ...formValues });
    }
  }
}

async function openBulkStudentModal() {
  const { value: text } = await Swal.fire({
    title: 'เพิ่มรายชื่อทีเดียวหลายคน',
    input: 'textarea',
    inputPlaceholder: 'วางรายชื่อบรรทัดละ 1 คน เช่น:\n1 นายกิตติพงศ์ ใจดี\n2 นางสาวชลธิชา รักเรียน',
    inputAttributes: { rows: 7 },
    showCancelButton: true,
    confirmButtonText: 'นำเข้ารายชื่อ',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#60A5FA'
  });

  if (!text) return;
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  let nextNum = state.students.length + 1;
  const students = lines.map(line => {
    const match = line.match(/^(\d+)[\s\t.]+(.+)$/);
    if (match) return { number: Number(match[1]), name: match[2].trim() };
    return { number: nextNum++, name: line };
  });

  if (students.length > 0) {
    const ok = await postAPI({ action: 'bulkAddStudents', students });
    if (ok) {
      Swal.fire('สำเร็จ', `เพิ่มรายชื่อนักเรียน ${students.length} คนเรียบร้อย`, 'success');
    }
  }
}

async function deleteStudent(studentId) {
  const res = await Swal.fire({
    title: 'ลบรายชื่อนักเรียนนี้?',
    text: 'ประวัติการจ่ายเงินเก่าจะยังคงถูกเก็บไว้ในระบบ',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'ลบรายชื่อ',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#F43F5E'
  });
  if (res.isConfirmed) {
    await postAPI({ action: 'deleteStudent', student_id: studentId });
  }
}

function showStudentHistory(studentId) {
  const student = state.students.find(s => s.student_id === studentId);
  if (!student) return;
  const txs = state.transactions.filter(t => t.student_id === studentId).sort((a, b) => b.date.localeCompare(a.date));
  const totalPaid = txs.filter(t => t.status === 'paid').reduce((s, t) => s + t.amount, 0);
  const totalUnpaid = txs.filter(t => t.status === 'unpaid').reduce((s, t) => s + t.amount, 0);

  const listHtml = txs.length === 0
    ? '<p class="text-sm text-slate-400 py-4">ยังไม่มีประวัติการจ่ายเงิน</p>'
    : `<div class="max-h-60 overflow-y-auto space-y-2 text-left mt-3">${txs.map(tx => {
        const topic = state.topics.find(tp => tp.topic_id === tx.topic_id);
        const isUnpaid = tx.status === 'unpaid';
        return `
          <div class="flex justify-between items-center p-2.5 rounded-xl ${isUnpaid ? 'bg-amber-50' : 'bg-slate-50'} text-xs">
            <div>
              <p class="font-medium text-slate-700">${escapeHtml(topic ? topic.title : 'รายการทั่วไป')}</p>
              <p class="text-slate-400">${tx.date}${isUnpaid ? ' • ค้างชำระ' : ''}</p>
            </div>
            <span class="font-semibold ${isUnpaid ? 'text-amber-700' : 'text-emerald-600'}">${isUnpaid ? 'ค้าง ' : '+'}${formatBaht(tx.amount)}</span>
          </div>
        `;
      }).join('')}</div>`;

  Swal.fire({
    title: `เลขที่ ${student.number} ${student.name}`,
    html: `
      <p class="text-sm text-sky-600 font-medium">ยอดจ่ายแล้วสะสม: ${formatBaht(totalPaid)}</p>
      ${totalUnpaid > 0 ? `<p class="text-xs text-amber-600 font-medium mt-0.5">ค้างชำระรายบุคคล: ${formatBaht(totalUnpaid)}</p>` : ''}
      ${listHtml}
    `,
    confirmButtonText: 'ปิด',
    confirmButtonColor: '#60A5FA'
  });
}

// ==========================================
// Helper Functions (วันที่ & การคำนวณ)
// ==========================================
function getTodayStr() {
  const d = new Date();
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().split('T')[0];
}

function getWeekRange(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  const day = d.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(d);
  mon.setDate(d.getDate() + diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  const fmt = dt => {
    const off = dt.getTimezoneOffset() * 60000;
    return new Date(dt.getTime() - off).toISOString().split('T')[0];
  };
  return { start: fmt(mon), end: fmt(sun) };
}

function isDateInPeriod(dateStr, period) {
  const today = getTodayStr();
  if (period === 'today') return dateStr === today;
  if (period === 'week') {
    const { start, end } = getWeekRange(today);
    return dateStr >= start && dateStr <= end;
  }
  if (period === 'month') {
    return dateStr.slice(0, 7) === today.slice(0, 7);
  }
  return true;
}

function getPaidMapForTopic(topic, refDateStr) {
  const map = {};
  const week = getWeekRange(refDateStr);

  state.transactions.forEach(tx => {
    if (tx.topic_id !== topic.topic_id || tx.status !== 'paid') return;
    let match = false;
    if (topic.type === 'onetime') {
      match = true;
    } else if (topic.frequency === 'daily') {
      match = tx.date === refDateStr;
    } else if (topic.frequency === 'weekly') {
      match = tx.date >= week.start && tx.date <= week.end;
    }
    if (match) map[tx.student_id] = tx;
  });
  return map;
}

function getUnpaidStudentsForTopic(topic, refDateStr) {
  const paidMap = getPaidMapForTopic(topic, refDateStr);
  return state.students.filter(s => !paidMap[s.student_id]);
}

function formatBaht(num) {
  return '฿' + Number(num || 0).toLocaleString('th-TH');
}

function formatBahtDec(num) {
  return '฿' + Number(num || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatNumberDec(num) {
  return Number(num || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatShortDate(dateStr) {
  if (!dateStr) return '-';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${(Number(y) + 543).toString().slice(-2)}`;
}

function formatThaiDate(dateStr) {
  if (!dateStr) return '-';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${Number(y) + 543}`;
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function setLoading(show) {
  document.getElementById('loadingOverlay').style.display = show ? 'flex' : 'none';
}
