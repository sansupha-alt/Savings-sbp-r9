// ==========================================
// ตั้งค่าลิงก์ Google Apps Script Web App URL
// ==========================================
const API_URL = 'https://script.google.com/macros/s/AKfycbxE5izzfsPbfZcgcyFUFLf6exUJ4MjcwUuZrIiEG2WsMHlPB4tiBsXHa6VNIMUbnNoxoQ/exec';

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
  reportRange: 'all', // ค่าเริ่มต้นแสดงทั้งหมดเพื่อเทียบตรงกับ Sheet ทันที
  topicPage: 1,
  topicsPerPage: 10,
  selectedForBatch: {} // { student_id: amount }
};

document.addEventListener('DOMContentLoaded', () => {
  const today = getTodayStr();
  document.getElementById('collectDateInput').value = today;
  document.getElementById('repMonthInput').value = today.slice(0, 7);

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
      Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'อัปเดตข้อมูลล่าสุดจาก Sheet แล้ว', showConfirmButton: false, timer: 1500 });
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

async function syncAndRepairSheet() {
  const confirm = await Swal.fire({
    title: 'ซิงค์และจัดระเบียบ Google Sheets?',
    text: 'ระบบจะจัดเรียงคอลัมน์ ซ่อมแซมวันที่/ตัวเลข และอัปเดตชีต Summary ให้ตรงกับหน้าเว็บ 100%',
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: 'ดำเนินการซิงค์',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#60A5FA'
  });
  if (!confirm.isConfirmed) return;

  const ok = await postAPI({ action: 'repairSheets' });
  if (ok) {
    Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'จัดระเบียบและซิงค์ฐานข้อมูล Sheet สำเร็จ', showConfirmButton: false, timer: 2000 });
  }
}

function applyData(data) {
  state.settings = {
    school_name: 'โรงเรียนเศรษฐบุตรบำเพ็ญ',
    class_name: 'ม.ปลาย ห้อง 9',
    initial_balance: 0,
    ...(data.settings || {})
  };
  state.settings.initial_balance = parseAmount(state.settings.initial_balance);

  state.students = (data.students || []).map(s => ({
    ...s,
    student_id: String(s.student_id || '').trim(),
    number: parseAmount(s.number),
    name: String(s.name || '').trim()
  }));

  state.topics = (data.topics || []).map(t => {
    let targets = [];
    if (Array.isArray(t.target_students)) {
      targets = t.target_students.map(id => String(id).trim()).filter(Boolean);
    } else if (typeof t.target_students === 'string' && t.target_students.trim()) {
      targets = t.target_students.split(',').map(id => id.trim()).filter(Boolean);
    }
    return {
      ...t,
      topic_id: String(t.topic_id || '').trim(),
      title: String(t.title || '').trim(),
      type: String(t.type || 'onetime').trim().toLowerCase(),
      frequency: String(t.frequency || 'none').trim().toLowerCase(),
      amount: parseAmount(t.amount),
      is_active: t.is_active === true || String(t.is_active).trim().toLowerCase() === 'true',
      target_students: targets
    };
  });

  state.transactions = (data.transactions || []).map(tx => {
    let st = String(tx.status || 'paid').trim().toLowerCase();
    if (!st || st === 'ชำระแล้ว' || st === 'จ่ายแล้ว' || /^\d{4}-\d{2}-\d{2}/.test(st)) {
      st = 'paid';
    }
    return {
      ...tx,
      tx_id: String(tx.tx_id || '').trim(),
      topic_id: String(tx.topic_id || '').trim(),
      topic_title: String(tx.topic_title || '').trim(),
      student_id: String(tx.student_id || '').trim(),
      student_name: String(tx.student_name || '').trim(),
      date: normalizeDateStr(tx.date),
      amount: parseAmount(tx.amount),
      status: st,
      note: String(tx.note || '').trim()
    };
  });

  state.expenses = (data.expenses || []).map(exp => ({
    ...exp,
    exp_id: String(exp.exp_id || '').trim(),
    date: normalizeDateStr(exp.date),
    title: String(exp.title || '').trim(),
    amount: parseAmount(exp.amount),
    note: String(exp.note || '').trim()
  }));

  document.getElementById('headerClassName').textContent = `เงินห้อง ${state.settings.class_name}`;
  updateAuthUI();
  populateAllDropdowns();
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

function populateAllDropdowns() {
  const activeTopics = state.topics.filter(t => t.is_active);

  // 1. Dropdown หน้าเก็บเงิน
  const collectSel = document.getElementById('collectTopicSelect');
  if (collectSel) {
    const curCollect = collectSel.value;
    if (activeTopics.length === 0) {
      collectSel.innerHTML = `<option value="">-- กรุณาเพิ่มหัวข้อก่อน --</option>`;
    } else {
      collectSel.innerHTML = activeTopics.map(t => {
        const tag = t.type === 'individual' ? `[รายบุคคล ${getApplicableStudentsForTopic(t).length} คน] ` : '';
        return `<option value="${t.topic_id}">${tag}${escapeHtml(t.title)} (${t.amount} บ.)</option>`;
      }).join('');
      if (curCollect && activeTopics.some(t => t.topic_id === curCollect)) {
        collectSel.value = curCollect;
      }
    }
  }

  // 2. Dropdown กรองแจ้งเตือนค้างชำระหน้า Dashboard
  const dashUnpaidSel = document.getElementById('dashUnpaidTopicFilter');
  if (dashUnpaidSel) {
    const curDash = dashUnpaidSel.value;
    dashUnpaidSel.innerHTML = `<option value="all">แสดงทุกหัวข้อที่เปิดเก็บ (${activeTopics.length})</option>` +
      activeTopics.map(t => `<option value="${t.topic_id}">${escapeHtml(t.title)}</option>`).join('');
    if (curDash && (curDash === 'all' || activeTopics.some(t => t.topic_id === curDash))) {
      dashUnpaidSel.value = curDash;
    }
  }

  // 3. Dropdown กรองหัวข้อหน้ารายงานบัญชี (รวมหัวข้อที่ปิดแล้วหรือถูกลบแต่มีประวัติรับเงิน)
  const repTopicSel = document.getElementById('repTopicFilter');
  if (repTopicSel) {
    const curRep = repTopicSel.value;
    const topicOptionsMap = new Map();
    state.topics.forEach(t => {
      topicOptionsMap.set(t.topic_id, `${t.title}${t.is_active ? '' : ' (ปิดแล้ว)'}`);
    });
    state.transactions.forEach(tx => {
      if (tx.topic_id && !topicOptionsMap.has(tx.topic_id)) {
        topicOptionsMap.set(tx.topic_id, `${tx.topic_title || tx.topic_id} (ลบแล้ว)`);
      }
    });

    let optsHtml = `<option value="all">ทุกหัวข้อรายรับ</option>`;
    topicOptionsMap.forEach((label, id) => {
      optsHtml += `<option value="${id}">${escapeHtml(label)}</option>`;
    });
    repTopicSel.innerHTML = optsHtml;
    if (curRep && (curRep === 'all' || topicOptionsMap.has(curRep))) {
      repTopicSel.value = curRep;
    }
  }
}

// ==========================================
// Helper: ดึงรายชื่อนักเรียนที่ต้องจ่ายของแต่ละหัวข้อ
// ==========================================
function getApplicableStudentsForTopic(topic) {
  if (!topic) return [];
  if (topic.type === 'individual') {
    const targetSet = new Set((topic.target_students || []).map(id => String(id).trim()));
    return state.students.filter(s => targetSet.has(String(s.student_id).trim()));
  }
  return state.students;
}

function getPaidMapForTopic(topic, refDateStr) {
  const map = {};
  const week = getWeekRange(refDateStr);
  const topicIdStr = String(topic.topic_id).trim();

  state.transactions.forEach(tx => {
    if (String(tx.topic_id).trim() !== topicIdStr || tx.status !== 'paid') return;
    let match = false;
    if (topic.type === 'onetime' || topic.type === 'individual') {
      match = true;
    } else if (topic.frequency === 'daily') {
      match = tx.date === refDateStr;
    } else if (topic.frequency === 'weekly') {
      match = tx.date >= week.start && tx.date <= week.end;
    }
    if (match) map[String(tx.student_id).trim()] = tx;
  });
  return map;
}

function getUnpaidStudentsForTopic(topic, refDateStr) {
  const targetStudents = getApplicableStudentsForTopic(topic);
  const paidMap = getPaidMapForTopic(topic, refDateStr);
  return targetStudents.filter(s => !paidMap[String(s.student_id).trim()]);
}

function getTopicTitle(tx) {
  const found = state.topics.find(t => t.topic_id === tx.topic_id);
  if (found) return found.title;
  if (tx.topic_title) return tx.topic_title;
  return 'รายรับอื่นๆ';
}

function getStudentDisplay(tx) {
  const found = state.students.find(s => s.student_id === tx.student_id);
  if (found) return `เลขที่ ${found.number} ${found.name}`;
  if (tx.student_name) return `${tx.student_number ? 'เลขที่ ' + tx.student_number + ' ' : ''}${tx.student_name}`;
  return tx.student_id || '-';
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
  const syncBtn = document.getElementById('btnSyncSheet');

  if (state.isTreasurer) {
    btn.innerHTML = `<i data-lucide="log-out" class="w-3.5 h-3.5"></i><span>ออก</span>`;
    btn.className = 'flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition';
    badge.textContent = `โหมดเหรัญญิก • ${state.settings.school_name}`;
    badge.className = 'text-[11px] text-emerald-600 font-medium leading-tight';
    addExpBtn.classList.remove('hidden');
    addExpBtn.classList.add('flex');
    syncBtn.classList.remove('hidden');
    syncBtn.classList.add('flex');
  } else {
    btn.innerHTML = `<i data-lucide="lock" class="w-3.5 h-3.5"></i><span>เหรัญญิก</span>`;
    btn.className = 'flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-sky-50 text-sky-700 hover:bg-sky-100 transition';
    badge.textContent = state.settings.school_name;
    badge.className = 'text-[11px] text-slate-400 leading-tight';
    addExpBtn.classList.add('hidden');
    addExpBtn.classList.remove('flex');
    syncBtn.classList.add('hidden');
    syncBtn.classList.remove('flex');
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
  const activeBtn = document.getElementById(`period-${period}`);
  if (activeBtn) {
    activeBtn.className = 'period-btn flex-1 py-1 text-xs font-medium rounded-md transition bg-white text-sky-600 shadow-sm';
  }
  renderDashboard();
}

function renderDashboard() {
  const paidTxs = state.transactions.filter(t => t.status === 'paid');
  const initialBal = parseAmount(state.settings.initial_balance);
  const totalInc = paidTxs.reduce((sum, t) => sum + t.amount, 0);
  const totalExp = state.expenses.reduce((sum, e) => sum + e.amount, 0);
  const netBalance = initialBal + totalInc - totalExp;

  document.getElementById('dashNetBalance').textContent = formatBaht(netBalance);
  document.getElementById('dashTotalIncome').textContent = formatBaht(totalInc);
  document.getElementById('dashTotalExpense').textContent = formatBaht(totalExp);

  const initialEl = document.getElementById('dashInitialNote');
  if (initialBal !== 0) {
    initialEl.classList.remove('hidden');
    initialEl.innerHTML = `ยอดยกมาตั้งต้น: <strong class="text-white">${formatBaht(initialBal)}</strong> •`;
  } else {
    initialEl.classList.add('hidden');
  }

  // ยอดตามช่วงเวลาที่เลือก (วันนี้ / สัปดาห์นี้ / เดือนนี้ / ทั้งหมด)
  const periodTxs = paidTxs.filter(t => isDateInPeriod(t.date, state.dashPeriod));
  const periodExps = state.expenses.filter(e => isDateInPeriod(e.date, state.dashPeriod));
  const pInc = periodTxs.reduce((s, t) => s + t.amount, 0);
  const pExp = periodExps.reduce((s, e) => s + e.amount, 0);

  document.getElementById('dashPeriodIncome').textContent = formatBaht(pInc);
  document.getElementById('dashPeriodExpense').textContent = formatBaht(pExp);

  const periodNames = { today: 'วันนี้', week: 'สัปดาห์นี้', month: 'เดือนนี้', all: 'สะสมทั้งหมด' };
  document.getElementById('dashPeriodTopicTitle').textContent = `สรุปรายรับแยกตามหัวข้อ (${periodNames[state.dashPeriod] || ''})`;

  // รวมยอดแยกตามหัวข้อ (รวมถึงหัวข้อที่ปิดแล้วแต่มีรายรับในช่วงเวลานั้น เพื่อให้ยอดรวมตรงกับ pInc เสมอ)
  const topicSumMap = new Map();
  state.topics.filter(t => t.is_active).forEach(t => {
    topicSumMap.set(t.topic_id, { title: t.title, sum: 0 });
  });
  periodTxs.forEach(tx => {
    const key = tx.topic_id || 'OTHER';
    if (!topicSumMap.has(key)) {
      topicSumMap.set(key, { title: getTopicTitle(tx), sum: 0 });
    }
    topicSumMap.get(key).sum += tx.amount;
  });

  const weeklySumContainer = document.getElementById('weeklyTopicSummary');
  if (topicSumMap.size === 0) {
    weeklySumContainer.innerHTML = `<p class="col-span-3 text-[11px] text-slate-400">ยังไม่มีรายการรายรับในช่วงเวลานี้</p>`;
  } else {
    let cards = '';
    topicSumMap.forEach(item => {
      cards += `
        <div class="bg-sky-50/60 border border-sky-100 rounded-lg px-2 py-1.5 text-center">
          <p class="text-[10px] text-slate-500 truncate">${escapeHtml(item.title)}</p>
          <p class="text-xs font-bold text-sky-700">${formatBaht(item.sum)}</p>
        </div>
      `;
    });
    weeklySumContainer.innerHTML = cards;
  }

  // แจ้งเตือนค้างชำระ พร้อมตัวกรองหัวข้อ
  const unpaidTopicFilter = document.getElementById('dashUnpaidTopicFilter')?.value || 'all';
  let activeTopics = state.topics.filter(t => t.is_active);
  if (unpaidTopicFilter !== 'all') {
    activeTopics = activeTopics.filter(t => t.topic_id === unpaidTopicFilter);
  }

  const container = document.getElementById('unpaidListContainer');
  if (activeTopics.length === 0) {
    container.innerHTML = `<div class="soft-card p-4 text-center text-xs text-slate-400">ไม่มีหัวข้อการเก็บเงินที่เปิดใช้งานตามตัวกรอง</div>`;
    document.getElementById('unpaidSummaryCount').textContent = '';
    return;
  }

  const cardsHtml = activeTopics.map(topic => {
    const targetStudents = getApplicableStudentsForTopic(topic);
    const unpaidStudents = getUnpaidStudentsForTopic(topic, getTodayStr());

    if (topic.type === 'individual' && targetStudents.length === 0) {
      return `
        <div class="soft-card p-3 flex items-center justify-between border-l-4 border-l-slate-300">
          <div>
            <div class="flex items-center gap-1.5">
              <p class="text-sm font-semibold text-slate-700">${escapeHtml(topic.title)}</p>
              <span class="text-[10px] px-1.5 py-0.5 rounded bg-purple-50 text-purple-700">รายบุคคล</span>
            </div>
            <p class="text-xs text-slate-400">ยังไม่ได้เลือกนักเรียนที่ต้องจ่ายในรายการนี้</p>
          </div>
          ${state.isTreasurer ? `
            <button onclick="openTargetStudentsModal('${topic.topic_id}')" class="px-2 py-1 rounded-lg bg-purple-50 text-purple-700 text-xs font-medium hover:bg-purple-100 transition">เลือกชื่อ</button>
          ` : ''}
        </div>
      `;
    }

    const periodLabel = topic.type === 'recurring'
      ? (topic.frequency === 'daily' ? 'รอบวันนี้' : 'รอบสัปดาห์นี้')
      : (topic.type === 'individual' ? `เฉพาะรายบุคคล (${targetStudents.length} คน)` : `รายการเฉพาะกิจ (${targetStudents.length} คน)`);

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
      <div class="soft-card p-3 border-l-4 ${topic.type === 'individual' ? 'border-l-purple-400' : 'border-l-rose-400'}">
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
  document.getElementById('unpaidSummaryCount').textContent = `(${activeTopics.length} หัวข้อ)`;
  lucide.createIcons();
}

function toggleUnpaidDetail(topicId) {
  const el = document.getElementById(`unpaid-detail-${topicId}`);
  if (el) el.classList.toggle('hidden');
}

function copyUnpaidList(topicId) {
  const topic = state.topics.find(t => t.topic_id === topicId);
  if (!topic) return;
  const unpaid = getUnpaidStudentsForTopic(topic, getTodayStr());
  const listText = unpaid.map(s => `- เลขที่ ${s.number} ${s.name}`).join('\n');
  const fullText = `แจ้งเตือนค้างชำระ: ${topic.title} (${topic.amount} บาท)\nยังไม่ชำระ ${unpaid.length} คน:\n${listText}`;

  navigator.clipboard.writeText(fullText).then(() => {
    Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'คัดลอกรายชื่อแล้ว พร้อมวางลงแชท', showConfirmButton: false, timer: 1800 });
  });
}

// ==========================================
// TAB 2: COLLECT (เก็บเงิน & ตัวกรองนักเรียน)
// ==========================================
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
  const searchKw = (document.getElementById('collectSearchInput')?.value || '').trim().toLowerCase();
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

  const targetStudents = getApplicableStudentsForTopic(topic);
  const paidMap = getPaidMapForTopic(topic, dateStr);

  // อัปเดตตัวเลขบนปุ่มตัวกรอง
  const totalPaidCount = targetStudents.filter(s => Boolean(paidMap[s.student_id])).length;
  const totalUnpaidCount = targetStudents.length - totalPaidCount;
  document.getElementById('cfilter-unpaid').textContent = `ยังไม่จ่าย (${totalUnpaidCount})`;
  document.getElementById('cfilter-paid').textContent = `จ่ายแล้ว (${totalPaidCount})`;
  document.getElementById('cfilter-all').textContent = `ทั้งหมด (${targetStudents.length})`;

  if (topic.type === 'individual') {
    indBar.classList.remove('hidden');
    document.getElementById('indAssignedCount').textContent = `(เลือกไว้ ${targetStudents.length} คน)`;

    if (targetStudents.length === 0) {
      container.innerHTML = `
        <div class="soft-card p-6 text-center space-y-2.5">
          <p class="text-xs text-slate-500">ยังไม่ได้เลือกนักเรียนที่ต้องจ่ายในรายการ <strong>"${escapeHtml(topic.title)}"</strong></p>
          <p class="text-[11px] text-slate-400">นักเรียนที่ไม่ได้ถูกเลือกจะไม่แสดงรายชื่อในหน้านี้</p>
          <button onclick="openTargetStudentsModal('${topic.topic_id}')" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 text-white text-xs font-medium shadow-sm hover:bg-purple-700 transition">
            <i data-lucide="user-plus" class="w-4 h-4"></i> คลิกเลือกนักเรียนที่ต้องจ่าย
          </button>
        </div>
      `;
      lucide.createIcons();
      return;
    }
  } else {
    indBar.classList.add('hidden');
  }

  const filtered = targetStudents.filter(s => {
    const isPaid = Boolean(paidMap[s.student_id]);
    if (state.collectFilter === 'unpaid' && isPaid) return false;
    if (state.collectFilter === 'paid' && !isPaid) return false;
    if (searchKw) {
      const matchName = s.name.toLowerCase().includes(searchKw) || String(s.number).includes(searchKw);
      if (!matchName) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="soft-card p-5 text-center text-xs text-slate-400">ไม่พบรายชื่อนักเรียนตามตัวกรอง</div>`;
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
              <p class="text-[11px] text-emerald-600">จ่ายแล้ว ${formatBaht(tx.amount)} (${tx.date || '-'})</p>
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

async function openTargetStudentsModal(overrideTopicId = null) {
  const topicId = overrideTopicId || document.getElementById('collectTopicSelect').value;
  const topic = state.topics.find(t => t.topic_id === topicId);
  if (!topic) return;

  if (state.students.length === 0) {
    Swal.fire('ยังไม่มีรายชื่อนักเรียน', 'กรุณาเพิ่มรายชื่อนักเรียนที่แท็บ "นักเรียน" ก่อน', 'info');
    return;
  }

  const currentTargets = new Set((topic.target_students || []).map(id => String(id).trim()));

  const listHtml = state.students.map(s => {
    const checked = currentTargets.has(String(s.student_id).trim()) ? 'checked' : '';
    return `
      <label class="target-stu-row flex items-center justify-between p-2 rounded-lg border border-slate-100 hover:bg-purple-50/50 cursor-pointer select-none text-left" data-search="${s.number} ${escapeHtml(s.name).toLowerCase()}">
        <div class="flex items-center gap-2">
          <span class="w-6 h-6 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold flex items-center justify-center">${s.number}</span>
          <span class="text-xs font-medium text-slate-700">${escapeHtml(s.name)}</span>
        </div>
        <input type="checkbox" class="target-stu-cb w-4 h-4 accent-purple-600 rounded" value="${s.student_id}" ${checked}>
      </label>
    `;
  }).join('');

  const { value: selectedIds } = await Swal.fire({
    title: 'เลือกนักเรียนที่ต้องจ่าย',
    html: `
      <p class="text-xs text-purple-700 font-medium mb-1">หัวข้อ: ${escapeHtml(topic.title)} (${formatBaht(topic.amount)})</p>
      <p id="swal-selected-counter" class="text-[11px] text-slate-500 mb-2">เลือกแล้ว <strong>${currentTargets.size}</strong> คน</p>
      <div class="flex gap-1.5 mb-2">
        <input id="swal-stu-search" type="text" placeholder="ค้นหาเลขที่หรือชื่อ..." class="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:outline-none">
        <button type="button" id="swal-select-all" class="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] hover:bg-slate-200">เลือกทั้งหมด</button>
        <button type="button" id="swal-clear-all" class="px-2 py-1 rounded-lg bg-rose-50 text-rose-600 text-[11px] hover:bg-rose-100">ล้าง</button>
      </div>
      <div id="swal-stu-list" class="max-h-64 overflow-y-auto space-y-1 pr-1">
        ${listHtml}
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'บันทึกรายชื่อที่เลือก',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#7C3AED',
    didOpen: () => {
      const popup = Swal.getPopup();
      const searchInput = popup.querySelector('#swal-stu-search');
      const counterEl = popup.querySelector('#swal-selected-counter');

      const updateCount = () => {
        const count = popup.querySelectorAll('.target-stu-cb:checked').length;
        counterEl.innerHTML = `เลือกแล้ว <strong>${count}</strong> คน`;
      };

      popup.querySelectorAll('.target-stu-cb').forEach(cb => cb.addEventListener('change', updateCount));

      searchInput.addEventListener('input', () => {
        const kw = searchInput.value.trim().toLowerCase();
        popup.querySelectorAll('.target-stu-row').forEach(row => {
          row.style.display = row.dataset.search.includes(kw) ? 'flex' : 'none';
        });
      });

      popup.querySelector('#swal-select-all').addEventListener('click', () => {
        popup.querySelectorAll('.target-stu-row').forEach(row => {
          if (row.style.display !== 'none') row.querySelector('.target-stu-cb').checked = true;
        });
        updateCount();
      });

      popup.querySelector('#swal-clear-all').addEventListener('click', () => {
        popup.querySelectorAll('.target-stu-cb').forEach(cb => { cb.checked = false; });
        updateCount();
      });
    },
    preConfirm: () => {
      const popup = Swal.getPopup();
      return Array.from(popup.querySelectorAll('.target-stu-cb:checked')).map(cb => String(cb.value).trim());
    }
  });

  if (selectedIds !== undefined) {
    const ok = await postAPI({
      action: 'updateTopicTargets',
      topic_id: topic.topic_id,
      target_students: selectedIds
    });
    if (ok) {
      Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: `อัปเดตรายชื่อผู้ต้องจ่าย (${selectedIds.length} คน)`, showConfirmButton: false, timer: 1600 });
    }
  }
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
    label.textContent = `เลือกจ่าย ${formatBaht(state.selectedForBatch[studentId])}`;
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
  document.getElementById('batchSaveText').textContent = `รับเงิน ${entries.length} คน • รวม ${formatBaht(total)}`;
  bar.classList.remove('hidden');
}

async function submitBatchTransactions() {
  const topicId = document.getElementById('collectTopicSelect').value;
  const dateStr = document.getElementById('collectDateInput').value || getTodayStr();

  const items = Object.entries(state.selectedForBatch).map(([student_id, amount]) => ({
    date: dateStr,
    topic_id: topicId,
    student_id,
    amount,
    status: 'paid',
    note: ''
  }));

  if (items.length === 0) return;
  const ok = await postAPI({ action: 'recordTransactions', items });
  if (ok) {
    Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: `บันทึกเรียบร้อย ${items.length} รายการ`, showConfirmButton: false, timer: 1800 });
  }
}

async function deleteTx(txId) {
  const res = await Swal.fire({
    title: 'ยกเลิกรายการจ่ายนี้?',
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
// TAB 3: ACCOUNTING REPORT (รายงานบัญชี & ตัวกรองละเอียด)
// ==========================================
function setReportRange(range) {
  state.reportRange = range;
  ['today', 'week', 'month', 'all', 'custom'].forEach(r => {
    const btn = document.getElementById(`rep-btn-${r}`);
    if (!btn) return;
    if (r === range) {
      btn.className = 'rep-btn py-1 rounded-lg text-[11px] font-medium bg-sky-100 text-sky-800 border border-sky-200';
    } else {
      btn.className = 'rep-btn py-1 rounded-lg text-[11px] font-medium bg-slate-50 text-slate-500 border border-slate-200';
    }
  });

  const monthWrap = document.getElementById('reportMonthWrap');
  const customWrap = document.getElementById('reportCustomDates');

  monthWrap.classList.toggle('hidden', range !== 'month');
  if (range === 'custom') {
    customWrap.classList.remove('hidden');
    customWrap.classList.add('grid');
  } else {
    customWrap.classList.add('hidden');
    customWrap.classList.remove('grid');
  }
  renderReport();
}

function resetReportFilters() {
  document.getElementById('repTypeFilter').value = 'all';
  document.getElementById('repTopicFilter').value = 'all';
  document.getElementById('repViewMode').value = 'grouped';
  document.getElementById('repSearchInput').value = '';
  document.getElementById('repMonthInput').value = getTodayStr().slice(0, 7);
  setReportRange('all');
}

function renderReport() {
  const today = getTodayStr();
  let startDate = '';
  let endDate = '';
  let periodTitle = '';

  if (state.reportRange === 'today') {
    startDate = today;
    endDate = today;
    periodTitle = `ประจำวันที่ ${formatThaiDate(today)}`;
  } else if (state.reportRange === 'week') {
    const w = getWeekRange(today);
    startDate = w.start;
    endDate = w.end;
    periodTitle = `ประจำสัปดาห์ (${formatThaiDate(startDate)} - ${formatThaiDate(endDate)})`;
  } else if (state.reportRange === 'month') {
    const ym = document.getElementById('repMonthInput').value || today.slice(0, 7);
    const [yStr, mStr] = ym.split('-');
    const lastDay = new Date(Number(yStr), Number(mStr), 0).getDate();
    startDate = `${ym}-01`;
    endDate = `${ym}-${String(lastDay).padStart(2, '0')}`;
    periodTitle = `ประจำเดือน ${formatThaiMonthYear(ym)}`;
  } else if (state.reportRange === 'custom') {
    let s = document.getElementById('repStartDate').value || '2000-01-01';
    let e = document.getElementById('repEndDate').value || '2099-12-31';
    if (s > e) { const tmp = s; s = e; e = tmp; }
    startDate = s;
    endDate = e;
    periodTitle = `ช่วงวันที่ ${formatThaiDate(startDate)} ถึง ${formatThaiDate(endDate)}`;
  } else {
    startDate = '';
    endDate = '';
    periodTitle = 'สรุปยอดสะสมทั้งหมด (ตรงตามฐานข้อมูล Sheet)';
  }

  const typeFilter = document.getElementById('repTypeFilter')?.value || 'all';
  const topicFilter = document.getElementById('repTopicFilter')?.value || 'all';
  const viewMode = document.getElementById('repViewMode')?.value || 'grouped';
  const searchKw = (document.getElementById('repSearchInput')?.value || '').trim().toLowerCase();

  // ตรวจสอบว่ากำลังดูบัญชีรวมทั้งหมด หรือกำลังกรองเฉพาะเงื่อนไขย่อย
  const isFilteredSubset = (typeFilter !== 'all') || (topicFilter !== 'all') || Boolean(searchKw);

  const allPaidTxs = state.transactions.filter(t => t.status === 'paid');

  // กรองชุดข้อมูลตามเงื่อนไข ประเภท + หัวข้อ + คำค้นหา ก่อนนำไปตัดช่วงเวลา
  let matchingTxs = [];
  if (typeFilter !== 'expense') {
    matchingTxs = allPaidTxs.filter(tx => {
      if (topicFilter !== 'all' && tx.topic_id !== topicFilter) return false;
      if (searchKw) {
        const hay = `${getTopicTitle(tx)} ${getStudentDisplay(tx)} ${tx.note || ''} ${tx.date || ''}`.toLowerCase();
        if (!hay.includes(searchKw)) return false;
      }
      return true;
    });
  }

  let matchingExps = [];
  // หากกรองเฉพาะหัวข้อรายรับใดหัวข้อหนึ่ง หรือเลือกเฉพาะรายรับ จะไม่นำรายจ่ายกลางห้องมารวมให้ยอดเพี้ยน
  if (typeFilter !== 'income' && topicFilter === 'all') {
    matchingExps = state.expenses.filter(exp => {
      if (searchKw) {
        const hay = `${exp.title || ''} ${exp.note || ''} ${exp.date || ''}`.toLowerCase();
        if (!hay.includes(searchKw)) return false;
      }
      return true;
    });
  }

  // แยกยอดก่อนช่วงเวลา (ยอดยกมา) และยอดในรอบช่วงเวลาที่เลือก
  const baseInitial = isFilteredSubset ? 0 : parseAmount(state.settings.initial_balance);
  let prevInc = 0;
  let prevExp = 0;
  let periodTxs = [];
  let periodExps = [];

  if (state.reportRange === 'all') {
    periodTxs = matchingTxs;
    periodExps = matchingExps;
  } else {
    prevInc = matchingTxs.filter(t => t.date && t.date < startDate).reduce((s, t) => s + t.amount, 0);
    prevExp = matchingExps.filter(e => e.date && e.date < startDate).reduce((s, e) => s + e.amount, 0);
    periodTxs = matchingTxs.filter(t => t.date >= startDate && t.date <= endDate);
    periodExps = matchingExps.filter(e => e.date >= startDate && e.date <= endDate);
  }

  const broughtForward = baseInitial + prevInc - prevExp;
  const periodTotalInc = periodTxs.reduce((s, t) => s + t.amount, 0);
  const periodTotalExp = periodExps.reduce((s, e) => s + e.amount, 0);
  const closingBalance = broughtForward + periodTotalInc - periodTotalExp;

  // แสดงหัวกระดาษและป้ายกำกับเงื่อนไขที่กรองอยู่
  document.getElementById('repHeaderSchool').textContent = `${state.settings.class_name} ${state.settings.school_name}`;
  document.getElementById('repHeaderPeriod').textContent = periodTitle;

  const condParts = [];
  if (typeFilter === 'income') condParts.push('เฉพาะรายรับ');
  if (typeFilter === 'expense') condParts.push('เฉพาะรายจ่าย');
  if (topicFilter !== 'all') {
    const selText = document.getElementById('repTopicFilter')?.selectedOptions?.[0]?.textContent || '';
    condParts.push(`หัวข้อ: ${selText}`);
  }
  if (searchKw) condParts.push(`คำค้น: "${searchKw}"`);
  document.getElementById('repHeaderCondition').textContent = condParts.length > 0
    ? `เงื่อนไขตัวกรอง: ${condParts.join(' • ')}`
    : 'เงื่อนไข: แสดงบัญชีรวมทั้งหมด (รายรับ-รายจ่าย)';

  document.getElementById('repBroughtForward').textContent = formatBahtDec(broughtForward);
  document.getElementById('repTotalIncome').textContent = formatBahtDec(periodTotalInc);
  document.getElementById('repTotalExpense').textContent = formatBahtDec(periodTotalExp);
  document.getElementById('repClosingBalance').textContent = formatBahtDec(closingBalance);

  // สรุปรายรับแยกตามหัวข้อ (ตามเงื่อนไขที่กรอง)
  const catMap = {};
  periodTxs.forEach(tx => {
    const title = getTopicTitle(tx);
    if (!catMap[title]) catMap[title] = { amt: 0, count: 0 };
    catMap[title].amt += tx.amount;
    catMap[title].count += 1;
  });

  const catContainer = document.getElementById('repCategoryBreakdown');
  const catEntries = Object.entries(catMap);
  if (catEntries.length === 0) {
    catContainer.innerHTML = `<p class="col-span-3 text-slate-400 text-[11px]">ไม่มีรายรับตามเงื่อนไขในช่วงเวลานี้</p>`;
  } else {
    catContainer.innerHTML = catEntries.map(([title, info]) => `
      <div class="flex justify-between items-center bg-white px-2 py-1.5 rounded-lg border border-slate-100">
        <span class="text-slate-600 truncate pr-1">${escapeHtml(title)} <span class="text-[10px] text-slate-400">(${info.count})</span></span>
        <span class="font-semibold text-emerald-700 whitespace-nowrap">${formatBaht(info.amt)}</span>
      </div>
    `).join('');
  }

  // สร้างรายการตารางสมุดเงินสด
  const ledger = [];
  if (viewMode === 'detailed') {
    periodTxs.forEach(tx => {
      ledger.push({
        date: tx.date || '',
        sortOrder: 1,
        label: `[รับ] ${getTopicTitle(tx)} - ${getStudentDisplay(tx)}${tx.note ? ' (' + tx.note + ')' : ''}`,
        income: tx.amount,
        expense: 0
      });
    });
  } else {
    const groupedInc = {};
    periodTxs.forEach(tx => {
      const key = `${tx.date}__${tx.topic_id}`;
      if (!groupedInc[key]) {
        groupedInc[key] = {
          date: tx.date || '',
          title: getTopicTitle(tx),
          count: 0,
          income: 0
        };
      }
      groupedInc[key].count += 1;
      groupedInc[key].income += tx.amount;
    });

    Object.values(groupedInc).forEach(g => {
      ledger.push({
        date: g.date,
        sortOrder: 1,
        label: `รับ${g.title} (${g.count} รายการ)`,
        income: g.income,
        expense: 0
      });
    });
  }

  periodExps.forEach(exp => {
    ledger.push({
      date: exp.date || '',
      sortOrder: 2,
      label: `[จ่าย] ${exp.title}${exp.note ? ' (' + exp.note + ')' : ''}`,
      income: 0,
      expense: exp.amount
    });
  });

  ledger.sort((a, b) => {
    const cmp = (a.date || '').localeCompare(b.date || '');
    return cmp !== 0 ? cmp : a.sortOrder - b.sortOrder;
  });

  let runningBal = broughtForward;
  let rowsHtml = `
    <tr class="bg-slate-50/70 font-medium text-slate-600">
      <td class="py-2 px-2 whitespace-nowrap">-</td>
      <td class="py-2 px-2">${isFilteredSubset ? 'ยอดยกมา (ตามเงื่อนไขที่กรอง)' : 'ยอดยกมา'}</td>
      <td class="py-2 px-2 text-right">-</td>
      <td class="py-2 px-2 text-right">-</td>
      <td class="py-2 px-2 text-right font-semibold">${formatNumberDec(runningBal)}</td>
    </tr>
  `;

  if (ledger.length === 0) {
    rowsHtml += `
      <tr>
        <td colspan="5" class="py-4 text-center text-slate-400">ไม่มีรายการเคลื่อนไหวตามเงื่อนไขที่เลือก</td>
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
      <td colspan="2" class="py-2 px-2 text-right">รวมตามเงื่อนไข (${periodTxs.length} รายรับ / ${periodExps.length} รายจ่าย) • คงเหลือสุทธิ</td>
      <td class="py-2 px-2 text-right text-emerald-700">${formatNumberDec(periodTotalInc)}</td>
      <td class="py-2 px-2 text-right text-rose-600">${formatNumberDec(periodTotalExp)}</td>
      <td class="py-2 px-2 text-right text-sky-800">${formatNumberDec(closingBalance)}</td>
    </tr>
  `;

  document.getElementById('repCashBookBody').innerHTML = rowsHtml;
}

// ==========================================
// TAB 4: EXPENSES (ค่าใช้จ่าย + ตัวกรอง)
// ==========================================
function renderExpenses() {
  const container = document.getElementById('expenseListContainer');
  const summaryEl = document.getElementById('expFilteredSummary');
  const periodFilter = document.getElementById('expPeriodFilter')?.value || 'all';
  const searchKw = (document.getElementById('expSearchInput')?.value || '').trim().toLowerCase();

  const filtered = state.expenses
    .filter(exp => {
      if (!isDateInPeriod(exp.date, periodFilter)) return false;
      if (searchKw) {
        const hay = `${exp.title} ${exp.note || ''} ${exp.date || ''}`.toLowerCase();
        if (!hay.includes(searchKw)) return false;
      }
      return true;
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const sumFiltered = filtered.reduce((s, e) => s + e.amount, 0);
  if (summaryEl) {
    summaryEl.innerHTML = `แสดง <strong>${filtered.length}</strong> รายการ • รวมเป็นเงิน <strong class="text-rose-600">${formatBahtDec(sumFiltered)}</strong>`;
  }

  if (filtered.length === 0) {
    container.innerHTML = `<div class="soft-card p-5 text-center text-xs text-slate-400">ไม่พบรายการค่าใช้จ่ายตามตัวกรอง</div>`;
    return;
  }

  container.innerHTML = filtered.map(exp => `
    <div class="soft-card px-3 py-2.5 flex items-center justify-between">
      <div>
        <p class="text-sm font-semibold text-slate-700 leading-tight">${escapeHtml(exp.title)}</p>
        <p class="text-[11px] text-slate-400 mt-0.5">${formatThaiDate(exp.date)}${exp.note ? ' • ' + escapeHtml(exp.note) : ''}</p>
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
      const popup = Swal.getPopup();
      const title = popup.querySelector('#exp-title').value.trim();
      const amount = parseAmount(popup.querySelector('#exp-amount').value);
      if (!title || amount <= 0) {
        Swal.showValidationMessage('กรุณากรอกรายการและจำนวนเงินให้ครบถ้วน');
        return false;
      }
      return {
        date: popup.querySelector('#exp-date').value,
        title,
        amount,
        note: popup.querySelector('#exp-note').value.trim()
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
// TAB 5: TOPICS (หัวข้อเก็บเงิน + ตัวกรอง + แสดงรายชื่อ + ลบ + แบ่งหน้า 10 รายการ)
// ==========================================
function onTopicFilterChange() {
  state.topicPage = 1;
  renderTopics();
}

function getFilteredTopics() {
  const filterVal = document.getElementById('topicTypeFilter')?.value || 'all';
  const searchKw = (document.getElementById('topicSearchInput')?.value || '').trim().toLowerCase();

  return state.topics.filter(t => {
    if (filterVal === 'active' && !t.is_active) return false;
    if (filterVal === 'inactive' && t.is_active) return false;
    if (['individual', 'recurring', 'onetime'].includes(filterVal) && t.type !== filterVal) return false;
    if (searchKw && !t.title.toLowerCase().includes(searchKw)) return false;
    return true;
  });
}

function setTopicPage(page) {
  const filtered = getFilteredTopics();
  const totalPages = Math.max(1, Math.ceil(filtered.length / state.topicsPerPage));
  state.topicPage = Math.min(Math.max(1, page), totalPages);
  renderTopics();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderTopics() {
  const container = document.getElementById('topicListContainer');
  const paginationEl = document.getElementById('topicPagination');
  const countEl = document.getElementById('topicTotalCount');

  const filteredTopics = getFilteredTopics();
  const totalTopics = filteredTopics.length;

  if (countEl) {
    countEl.textContent = state.topics.length > 0 ? `(แสดง ${totalTopics} จาก ${state.topics.length} รายการ)` : '';
  }

  if (totalTopics === 0) {
    container.innerHTML = `<div class="soft-card p-5 text-center text-xs text-slate-400">ไม่พบหัวข้อการเก็บเงินตามตัวกรอง</div>`;
    if (paginationEl) paginationEl.innerHTML = '';
    return;
  }

  const totalPages = Math.max(1, Math.ceil(totalTopics / state.topicsPerPage));
  if (state.topicPage > totalPages) state.topicPage = totalPages;
  if (state.topicPage < 1) state.topicPage = 1;

  const startIdx = (state.topicPage - 1) * state.topicsPerPage;
  const pageTopics = filteredTopics.slice(startIdx, startIdx + state.topicsPerPage);
  const todayStr = getTodayStr();

  container.innerHTML = pageTopics.map(t => {
    const targetStudents = getApplicableStudentsForTopic(t);
    const paidMap = getPaidMapForTopic(t, todayStr);
    const paidCount = targetStudents.filter(s => Boolean(paidMap[s.student_id])).length;
    const unpaidCount = targetStudents.length - paidCount;
    const topicCollectedTotal = state.transactions
      .filter(tx => tx.topic_id === t.topic_id && tx.status === 'paid')
      .reduce((s, tx) => s + tx.amount, 0);

    let typeLabel = 'รายการเฉพาะกิจ';
    let badgeClass = 'bg-amber-50 text-amber-700';
    if (t.type === 'recurring') {
      typeLabel = t.frequency === 'daily' ? 'เก็บประจำ (รายวัน)' : 'เก็บประจำ (รายสัปดาห์)';
      badgeClass = 'bg-sky-50 text-sky-700';
    } else if (t.type === 'individual') {
      typeLabel = `เฉพาะรายบุคคล (${targetStudents.length} คน)`;
      badgeClass = 'bg-purple-50 text-purple-700';
    }

    let targetsHtml = '';
    if (t.type === 'individual') {
      if (targetStudents.length === 0) {
        targetsHtml = `
          <div class="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-between">
            <span>ยังไม่ได้เลือกรายชื่อนักเรียนที่ต้องจ่าย</span>
            <button onclick="openTargetStudentsModal('${t.topic_id}')" class="text-purple-600 font-medium hover:underline">+ เลือกรายชื่อ</button>
          </div>
        `;
      } else {
        const studentBadges = targetStudents.map(s => {
          const isPaid = Boolean(paidMap[s.student_id]);
          const cls = isPaid
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-purple-50 text-purple-700 border-purple-200';
          const icon = isPaid ? '✓ ' : '';
          return `<span class="inline-block text-[11px] px-2 py-0.5 rounded-md border ${cls}">${icon}เลขที่ ${s.number} ${escapeHtml(s.name)}</span>`;
        }).join('');

        targetsHtml = `
          <div class="mt-2 pt-2 border-t border-slate-100">
            <p class="text-[11px] text-slate-500 mb-1.5">
              รายชื่อที่ต้องจ่าย <strong class="text-purple-700">${targetStudents.length} คน</strong>
              <span class="text-emerald-600">(จ่ายแล้ว ${paidCount}</span> / <span class="text-rose-500">ค้าง ${unpaidCount})</span>
            </p>
            <div class="flex flex-wrap gap-1">${studentBadges}</div>
          </div>
        `;
      }
    } else {
      targetsHtml = `
        <div class="mt-1.5 text-[11px] text-slate-400">
          นักเรียนทั้งหมด <strong>${targetStudents.length} คน</strong> • จ่ายแล้ว <span class="text-emerald-600 font-medium">${paidCount}</span> / ค้าง <span class="text-rose-500 font-medium">${unpaidCount}</span>
        </div>
      `;
    }

    return `
      <div class="soft-card px-3 py-2.5 ${t.is_active ? '' : 'opacity-65'}">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <p class="text-sm font-semibold text-slate-700">${escapeHtml(t.title)}</p>
              <span class="px-1.5 py-0.5 rounded-md text-[10px] font-medium ${badgeClass}">${typeLabel}</span>
            </div>
            <p class="text-[11px] text-slate-500 mt-0.5">
              ยอดมาตรฐาน: <strong>${formatBaht(t.amount)}</strong> • เก็บสะสมแล้ว: <strong class="text-emerald-600">${formatBaht(topicCollectedTotal)}</strong>
            </p>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            ${t.type === 'individual' ? `
              <button onclick="openTargetStudentsModal('${t.topic_id}')" title="เลือกนักเรียนที่ต้องจ่าย" class="px-2 py-1 rounded-lg bg-purple-50 text-purple-700 text-[11px] font-medium hover:bg-purple-100 transition flex items-center gap-1">
                <i data-lucide="user-check" class="w-3.5 h-3.5"></i> เลือกชื่อ
              </button>
            ` : ''}
            <button onclick="toggleTopicStatus('${t.topic_id}', ${!t.is_active})" class="px-2 py-1 rounded-lg text-[11px] font-medium transition ${t.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}">
              ${t.is_active ? 'เปิดอยู่' : 'ปิดแล้ว'}
            </button>
            <button onclick="openTopicModal('${t.topic_id}')" title="แก้ไขหัวข้อ" class="p-1.5 rounded-lg bg-slate-50 text-slate-400 hover:text-sky-600 transition">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
            </button>
            <button onclick="deleteTopic('${t.topic_id}')" title="ลบหัวข้อนี้" class="p-1.5 rounded-lg bg-slate-50 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
        ${targetsHtml}
      </div>
    `;
  }).join('');

  if (paginationEl) {
    if (totalPages <= 1) {
      paginationEl.innerHTML = '';
    } else {
      const startItem = startIdx + 1;
      const endItem = Math.min(startIdx + state.topicsPerPage, totalTopics);
      let pageButtons = '';
      for (let p = 1; p <= totalPages; p++) {
        const activeCls = p === state.topicPage
          ? 'bg-sky-500 text-white border-sky-500 font-semibold'
          : 'bg-white text-slate-600 border-slate-200 hover:bg-sky-50';
        pageButtons += `<button onclick="setTopicPage(${p})" class="w-7 h-7 rounded-lg border text-xs transition ${activeCls}">${p}</button>`;
      }

      paginationEl.innerHTML = `
        <div class="soft-card px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <span class="text-[11px] text-slate-500">แสดง ${startItem}-${endItem} จาก ${totalTopics} รายการ (หน้า ${state.topicPage}/${totalPages})</span>
          <div class="flex items-center gap-1">
            <button onclick="setTopicPage(${state.topicPage - 1})" ${state.topicPage === 1 ? 'disabled' : ''} class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition">ก่อนหน้า</button>
            ${pageButtons}
            <button onclick="setTopicPage(${state.topicPage + 1})" ${state.topicPage === totalPages ? 'disabled' : ''} class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition">ถัดไป</button>
          </div>
        </div>
      `;
    }
  }

  lucide.createIcons();
}

async function openTopicModal(topicId = null) {
  const existing = topicId ? state.topics.find(t => t.topic_id === topicId) : null;
  const existingTargets = new Set((existing?.target_students || []).map(id => String(id).trim()));

  const studentCheckboxes = state.students.map(s => `
    <label class="modal-top-stu-row flex items-center justify-between px-2 py-1.5 rounded-lg border border-slate-100 hover:bg-purple-50/40 cursor-pointer text-xs" data-search="${s.number} ${escapeHtml(s.name).toLowerCase()}">
      <span>เลขที่ ${s.number} ${escapeHtml(s.name)}</span>
      <input type="checkbox" class="modal-top-stu-cb w-4 h-4 accent-purple-600" value="${s.student_id}" ${existingTargets.has(String(s.student_id).trim()) ? 'checked' : ''}>
    </label>
  `).join('');

  const { value: formValues } = await Swal.fire({
    title: existing ? 'แก้ไขหัวข้อเก็บเงิน' : 'เพิ่มหัวข้อเก็บเงินใหม่',
    html: `
      <div class="space-y-2.5 text-left">
        <input id="top-title" type="text" value="${existing ? escapeHtml(existing.title) : ''}" placeholder="ชื่อหัวข้อ (เช่น ค่าห้อง, ค่าเวร, ค่าคำหยาบคาย)" class="w-full rounded-xl border p-2.5 text-sm">
        <input id="top-amount" type="number" value="${existing ? existing.amount : ''}" placeholder="จำนวนเงินมาตรฐาน (บาท)" class="w-full rounded-xl border p-2.5 text-sm">
        <select id="top-type" class="w-full rounded-xl border p-2.5 text-sm">
          <option value="recurring" ${existing?.type === 'recurring' ? 'selected' : ''}>เก็บทุกคนตามรอบ (เช่น ค่าห้อง)</option>
          <option value="individual" ${existing?.type === 'individual' ? 'selected' : ''}>เก็บเฉพาะรายบุคคล (เลือกคนที่ต้องจ่าย)</option>
          <option value="onetime" ${existing?.type === 'onetime' ? 'selected' : ''}>เก็บทุกคนเฉพาะกิจ (เช่น ค่าชีท)</option>
        </select>

        <div id="top-freq-wrap" style="display: ${(!existing || existing.type === 'recurring') ? 'block' : 'none'}">
          <select id="top-freq" class="w-full rounded-xl border p-2.5 text-sm">
            <option value="weekly" ${existing?.frequency === 'weekly' ? 'selected' : ''}>เช็กยอดทุกสัปดาห์ (จันทร์-อาทิตย์)</option>
            <option value="daily" ${existing?.frequency === 'daily' ? 'selected' : ''}>เช็กยอดทุกวัน</option>
          </select>
        </div>

        <div id="top-targets-wrap" style="display: ${existing?.type === 'individual' ? 'block' : 'none'}" class="border border-purple-100 bg-purple-50/30 rounded-xl p-2.5 space-y-1.5">
          <div class="flex items-center justify-between">
            <p class="text-xs font-semibold text-purple-800">เลือกนักเรียนที่ต้องจ่าย:</p>
            <span id="modal-top-count" class="text-[11px] font-medium text-purple-600">เลือกแล้ว ${existingTargets.size} คน</span>
          </div>
          <div class="flex gap-1">
            <input id="modal-top-search" type="text" placeholder="ค้นหาเลขที่หรือชื่อ..." class="flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs focus:outline-none">
            <button type="button" id="modal-top-sel-all" class="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] text-slate-600">ทั้งหมด</button>
            <button type="button" id="modal-top-clr-all" class="px-2 py-1 rounded-lg bg-rose-50 text-[10px] text-rose-600">ล้าง</button>
          </div>
          <div class="max-h-44 overflow-y-auto space-y-1 bg-white p-1.5 rounded-lg border border-slate-100">
            ${studentCheckboxes || '<p class="text-xs text-slate-400 p-2">ยังไม่มีรายชื่อนักเรียน</p>'}
          </div>
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#60A5FA',
    didOpen: () => {
      const popup = Swal.getPopup();
      const typeSel = popup.querySelector('#top-type');
      const countEl = popup.querySelector('#modal-top-count');
      const searchInput = popup.querySelector('#modal-top-search');

      const updateCount = () => {
        const cnt = popup.querySelectorAll('.modal-top-stu-cb:checked').length;
        countEl.textContent = `เลือกแล้ว ${cnt} คน`;
      };

      typeSel.addEventListener('change', () => {
        popup.querySelector('#top-freq-wrap').style.display = typeSel.value === 'recurring' ? 'block' : 'none';
        popup.querySelector('#top-targets-wrap').style.display = typeSel.value === 'individual' ? 'block' : 'none';
      });

      popup.querySelectorAll('.modal-top-stu-cb').forEach(cb => cb.addEventListener('change', updateCount));

      searchInput.addEventListener('input', () => {
        const kw = searchInput.value.trim().toLowerCase();
        popup.querySelectorAll('.modal-top-stu-row').forEach(row => {
          row.style.display = row.dataset.search.includes(kw) ? 'flex' : 'none';
        });
      });

      popup.querySelector('#modal-top-sel-all').addEventListener('click', () => {
        popup.querySelectorAll('.modal-top-stu-row').forEach(row => {
          if (row.style.display !== 'none') row.querySelector('.modal-top-stu-cb').checked = true;
        });
        updateCount();
      });

      popup.querySelector('#modal-top-clr-all').addEventListener('click', () => {
        popup.querySelectorAll('.modal-top-stu-cb').forEach(cb => { cb.checked = false; });
        updateCount();
      });
    },
    preConfirm: () => {
      const popup = Swal.getPopup();
      const title = popup.querySelector('#top-title').value.trim();
      const amountRaw = popup.querySelector('#top-amount').value.trim();
      const amount = parseAmount(amountRaw);
      const type = popup.querySelector('#top-type').value;
      const frequency = type === 'recurring' ? popup.querySelector('#top-freq').value : 'none';
      const target_students = type === 'individual'
        ? Array.from(popup.querySelectorAll('.modal-top-stu-cb:checked')).map(cb => String(cb.value).trim())
        : [];

      if (!title || amountRaw === '' || amount < 0) {
        Swal.showValidationMessage('กรุณากรอกชื่อหัวข้อและจำนวนเงินให้ถูกต้อง');
        return false;
      }
      return { title, amount, type, frequency, target_students };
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

async function deleteTopic(topicId) {
  const topic = state.topics.find(t => t.topic_id === topicId);
  if (!topic) return;

  const res = await Swal.fire({
    title: 'ลบหัวข้อนี้?',
    html: `ต้องการลบหัวข้อ <strong>"${escapeHtml(topic.title)}"</strong> ใช่หรือไม่?<br><span class="text-xs text-slate-400">ประวัติยอดเงินที่บันทึกไว้แล้วจะยังคงอยู่ในรายงานบัญชี</span>`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'ลบหัวข้อ',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#F43F5E'
  });

  if (res.isConfirmed) {
    const ok = await postAPI({ action: 'deleteTopic', topic_id: topicId });
    if (ok) {
      Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'ลบหัวข้อเรียบร้อยแล้ว', showConfirmButton: false, timer: 1600 });
    }
  }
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
          <p class="text-[11px] text-slate-400">แตะเพื่อดูประวัติการจ่ายและรายการค้าง</p>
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
      const popup = Swal.getPopup();
      const number = parseAmount(popup.querySelector('#stu-num').value);
      const name = popup.querySelector('#stu-name').value.trim();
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
  const txs = state.transactions.filter(t => t.student_id === studentId && t.status === 'paid').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const totalPaid = txs.reduce((s, t) => s + t.amount, 0);

  const pendingTopics = state.topics.filter(tp => tp.is_active && getUnpaidStudentsForTopic(tp, getTodayStr()).some(u => u.student_id === studentId));

  const pendingHtml = pendingTopics.length > 0
    ? `<div class="mt-2 p-2 rounded-xl bg-rose-50 border border-rose-100 text-left text-xs">
        <p class="font-semibold text-rose-700 mb-1">รายการที่ยังต้องชำระ (${pendingTopics.length}):</p>
        ${pendingTopics.map(tp => `<p class="text-rose-600">• ${escapeHtml(tp.title)} (${formatBaht(tp.amount)})</p>`).join('')}
      </div>`
    : '';

  const listHtml = txs.length === 0
    ? '<p class="text-sm text-slate-400 py-4">ยังไม่มีประวัติการจ่ายเงิน</p>'
    : `<div class="max-h-52 overflow-y-auto space-y-1.5 text-left mt-3">${txs.map(tx => `
          <div class="flex justify-between items-center p-2 rounded-xl bg-slate-50 text-xs">
            <div>
              <p class="font-medium text-slate-700">${escapeHtml(getTopicTitle(tx))}</p>
              <p class="text-slate-400">${formatThaiDate(tx.date)}</p>
            </div>
            <span class="font-semibold text-emerald-600">+${formatBaht(tx.amount)}</span>
          </div>
        `).join('')}</div>`;

  Swal.fire({
    title: `เลขที่ ${student.number} ${student.name}`,
    html: `
      <p class="text-sm text-sky-600 font-medium">ยอดจ่ายแล้วสะสม: ${formatBaht(totalPaid)}</p>
      ${pendingHtml}
      ${listHtml}
    `,
    confirmButtonText: 'ปิด',
    confirmButtonColor: '#60A5FA'
  });
}

// ==========================================
// Helper Functions (แปลงวันที่, ตัวเลข & รูปแบบแสดงผล)
// ==========================================
function parseAmount(val) {
  if (typeof val === 'number') return isFinite(val) ? val : 0;
  if (val === null || val === undefined) return 0;
  const cleaned = String(val).replace(/[^0-9.-]/g, '');
  const num = parseFloat(cleaned);
  return isFinite(num) ? num : 0;
}

function normalizeDateStr(val) {
  if (!val) return '';
  const str = String(val).trim();
  if (!str) return '';

  let m1 = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (m1) {
    let y = Number(m1[1]);
    if (y >= 2400) y -= 543;
    return `${y}-${String(Number(m1[2])).padStart(2, '0')}-${String(Number(m1[3])).padStart(2, '0')}`;
  }

  let m2 = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m2) {
    let y = Number(m2[3]);
    if (y >= 2400) y -= 543;
    return `${y}-${String(Number(m2[2])).padStart(2, '0')}-${String(Number(m2[1])).padStart(2, '0')}`;
  }

  return str;
}

function getTodayStr() {
  const d = new Date();
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().split('T')[0];
}

function getWeekRange(dateStr) {
  const clean = normalizeDateStr(dateStr) || getTodayStr();
  const d = new Date(clean + 'T00:00:00');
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
  if (period === 'all') return true;
  if (!dateStr) return false;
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

function formatBaht(num) {
  return '฿' + parseAmount(num).toLocaleString('th-TH');
}

function formatBahtDec(num) {
  return '฿' + parseAmount(num).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatNumberDec(num) {
  return parseAmount(num).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatShortDate(dateStr) {
  const clean = normalizeDateStr(dateStr);
  if (!clean || !clean.includes('-')) return '-';
  const [y, m, d] = clean.split('-');
  return `${d}/${m}/${(Number(y) + 543).toString().slice(-2)}`;
}

function formatThaiDate(dateStr) {
  const clean = normalizeDateStr(dateStr);
  if (!clean || !clean.includes('-')) return '-';
  const [y, m, d] = clean.split('-');
  return `${d}/${m}/${Number(y) + 543}`;
}

function formatThaiMonthYear(ymStr) {
  if (!ymStr || !ymStr.includes('-')) return ymStr || '-';
  const months = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const [y, m] = ymStr.split('-');
  return `${months[Number(m) - 1] || m} พ.ศ. ${Number(y) + 543}`;
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function setLoading(show) {
  document.getElementById('loadingOverlay').style.display = show ? 'flex' : 'none';
}
